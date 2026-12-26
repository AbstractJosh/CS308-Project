// Sprint 2 (Luis): place an order in one transaction (handbook 7.4, SCRUM-35).
// Stock goes down and never below zero, popularity (units sold) goes up, the cart is emptied.
// If any step fails, the transaction rolls back and nothing is saved.
//
// The checkout API (POST /checkout) plugs the bank, the payment row and the invoice in
// through the two hooks of placeOrder, so they run inside the same transaction:
//   placeOrder(userId, { deliveryAddress, cardLast4 }, {
//     pay: async ({ trx, total }) => ...,               // after the stock check, before any write
//     afterWrite: async ({ trx, orderId, total, paid }) => ...,  // before the commit
//   });
// Whatever pay returns is passed on as `paid`. Throwing from a hook (for example the 402
// "Payment was rejected by the bank") rolls everything back.
import db from '../db/knex.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';
import { checkLoweredSeen } from '../utils/cartUtils.js';
import { lowerCartsToStock, unseenLowered } from './cart.service.js';
import {
  buildOrderLines,
  canViewOrder,
  checkStock,
  orderTotal,
  toOrder,
  toOrders,
} from '../utils/orderUtils.js';

// Locks the user's cart and the products in it, then checks the stock (handbook 7.4 steps 2-3).
// Returns { cartId, lines, total }. Empty cart: 400. Not enough stock: 409.
async function lockCartForOrder(trx, userId) {
  // Locking the cart row first means two checkouts of the same user run one after the other:
  // the second one then finds an empty cart instead of ordering the same items twice.
  // NO KEY UPDATE (not UPDATE) so the cart routes, which only need the cart's key, never wait on it.
  const cart = await trx('carts').where({ user_id: userId }).forNoKeyUpdate().first('id');
  if (!cart) throw badRequest('Your cart is empty');

  const cartLines = await trx('cart_items')
    .where({ cart_id: cart.id })
    .orderBy('id', 'asc')
    .select('product_id', 'quantity');
  // SCRUM-156: read after the lines, so a lowered line is never missed. Before the empty check,
  // because the last line may have been removed at stock 0.
  checkLoweredSeen(await unseenLowered(trx, cart.id));
  if (cartLines.length === 0) throw badRequest('Your cart is empty');

  // Lock in id order, like the cart merge, so two checkouts touching the same products cannot
  // deadlock. Until the commit nobody else can change this stock (handbook 7.8).
  const productRows = await trx('products')
    .whereIn(
      'id',
      cartLines.map((line) => line.productId),
    )
    .orderBy('id', 'asc')
    .forUpdate()
    .select('id', 'name', 'model', 'price', 'cost', 'quantity_in_stock', 'is_active');
  const products = new Map(productRows.map((product) => [product.id, product]));

  const lines = buildOrderLines(cartLines, products);
  if (lines.length === 0) throw badRequest('Your cart is empty');
  checkStock(lines);

  return { cartId: cart.id, lines, total: orderTotal(lines) };
}

// Writes the order, its items and one delivery row per item, takes the stock and adds the
// popularity, and empties the cart (handbook 7.4 steps 5-6). Returns the new order id.
async function writeOrder(trx, userId, { cartId, lines, total }, { deliveryAddress, cardLast4 }) {
  const [order] = await trx('orders')
    .insert({ user_id: userId, total, delivery_address: deliveryAddress, card_last4: cardLast4 })
    .returning('id');

  const items = await trx('order_items')
    .insert(
      lines.map((line) => ({
        order_id: order.id,
        product_id: line.productId,
        quantity: line.quantity,
        unit_price: line.unitPrice,
        unit_cost: line.unitCost,
      })),
    )
    .returning(['id', 'product_id']);

  // The product manager's delivery list (req 12): one row per order item.
  const itemIds = new Map(items.map((item) => [item.productId, item.id]));
  await trx('deliveries').insert(
    lines.map((line) => ({
      order_id: order.id,
      order_item_id: itemIds.get(line.productId),
      customer_id: userId,
      product_id: line.productId,
      quantity: line.quantity,
      total_price: line.lineTotal,
      delivery_address: deliveryAddress,
    })),
  );

  for (const line of lines) {
    // The rows are locked and checkStock passed, so this always matches one row. The extra
    // condition (and the CHECK quantity_in_stock >= 0) still guards against going below zero.
    const updated = await trx('products')
      .where({ id: line.productId })
      .andWhere('quantity_in_stock', '>=', line.quantity)
      .update({
        quantity_in_stock: trx.raw('quantity_in_stock - ?', [line.quantity]),
        popularity: trx.raw('popularity + ?', [line.quantity]),
        updated_at: trx.fn.now(),
      });
    if (updated !== 1) throw conflict(`${line.name} has only ${line.stock} left`);
  }

  // Removed products the order left out go too: they can no longer be bought.
  await trx('cart_items').where({ cart_id: cartId }).del();

  // SCRUM-156: other carts that hold more than what is left now are lowered too.
  for (const line of lines) await lowerCartsToStock(trx, line.productId, line.stock - line.quantity);
  return order.id;
}

const ORDER_COLUMNS = ['id', 'status', 'total', 'delivery_address', 'card_last4', 'created_at', 'delivered_at'];

// GET-style read of one order as the Order object of handbook 8.1. Pass trx to read inside
// a transaction. Owner and staff checks belong to the route that calls this.
export async function getOrder(orderId, trx = db) {
  const order = await trx('orders')
    .where({ id: orderId })
    .first(ORDER_COLUMNS);
  if (!order) throw notFound('Order not found');

  const items = await trx('order_items as oi')
    .join('products as p', 'p.id', 'oi.product_id')
    .where('oi.order_id', orderId)
    .orderBy('oi.id', 'asc')
    .select('oi.id', 'oi.product_id', 'p.name', 'p.model', 'oi.quantity', 'oi.unit_price');
  const invoice = await trx('invoices').where({ order_id: orderId }).first('id', 'invoice_number');
  return toOrder(order, items, invoice);
}

// Places the user's cart as one order, all or nothing (handbook 7.4). Returns { order, paid }.
// deliveryAddress and cardLast4 come already validated from the checkout route.
export async function placeOrder(userId, { deliveryAddress, cardLast4 }, hooks = {}) {
  return db.transaction(async (trx) => {
    const prepared = await lockCartForOrder(trx, userId);
    const paid = hooks.pay ? await hooks.pay({ trx, total: prepared.total }) : undefined;
    const orderId = await writeOrder(trx, userId, prepared, { deliveryAddress, cardLast4 });
    if (hooks.afterWrite) await hooks.afterWrite({ trx, orderId, total: prepared.total, paid });
    return { order: await getOrder(orderId, trx), paid };
  });
}

// GET /orders (SCRUM-105): the user's own orders, newest first, each as the Order object of
// handbook 8.1. Three queries in all, not some per order. No orders: [].
export async function listOrders(userId) {
  const orders = await db('orders')
    .where({ user_id: userId })
    .orderBy([
      { column: 'created_at', order: 'desc' },
      { column: 'id', order: 'desc' }, // same timestamp: the later order first
    ])
    .select(ORDER_COLUMNS);
  if (orders.length === 0) return [];

  const orderIds = orders.map((order) => order.id);
  const items = await db('order_items as oi')
    .join('products as p', 'p.id', 'oi.product_id')
    .whereIn('oi.order_id', orderIds)
    .orderBy('oi.id', 'asc')
    .select('oi.id', 'oi.order_id', 'oi.product_id', 'p.name', 'p.model', 'oi.quantity', 'oi.unit_price');
  const invoices = await db('invoices').whereIn('order_id', orderIds).select('id', 'order_id', 'invoice_number');
  return toOrders(orders, items, invoices);
}

// GET /orders/:id (SCRUM-105): one order for its customer or staff.
// Unknown id: 404 "Order not found". Another customer's order: 403.
export async function getOrderForUser(orderId, user) {
  const row = await db('orders').where({ id: orderId }).first('user_id');
  if (!row) throw notFound('Order not found');
  if (!canViewOrder(user, row.userId)) throw forbidden();
  return getOrder(orderId);
}

// POST /orders/:id/cancel (SCRUM-81, req 14, handbook 7.5): the customer cancels their own
// order while it is PROCESSING. One transaction: the order row is locked first, so a cancel and
// the product manager's move to IN_TRANSIT cannot both happen. Every item's quantity goes back
// into stock and comes off popularity (units sold), undoing step 6 of the checkout.
// Unknown id: 404. Another customer's order: 403. Not PROCESSING: 400. Returns the Order object.
export async function cancelOrder(orderId, userId) {
  return db.transaction(async (trx) => {
    const order = await trx('orders').where({ id: orderId }).forUpdate().first('user_id', 'status');
    if (!order) throw notFound('Order not found');
    if (Number(order.userId) !== Number(userId)) throw forbidden();
    if (order.status !== 'PROCESSING') {
      throw badRequest(`This order is ${order.status}, so it can no longer be cancelled`);
    }

    await trx('orders').where({ id: orderId }).update({ status: 'CANCELLED', updated_at: trx.fn.now() });
    // Product id order, the same order checkout locks them in, so the two cannot deadlock.
    const items = await trx('order_items')
      .where({ order_id: orderId })
      .orderBy('product_id', 'asc')
      .select('product_id', 'quantity');
    for (const item of items) {
      await trx('products')
        .where({ id: item.productId })
        .update({
          quantity_in_stock: trx.raw('quantity_in_stock + ?', [item.quantity]),
          popularity: trx.raw('popularity - ?', [item.quantity]),
          updated_at: trx.fn.now(),
        });
    }
    return getOrder(orderId, trx);
  });
}
