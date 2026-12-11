// SCRUM-115 (Murat): demo data for ratings and comments (requirement 5, handbook 7.7).
// A product can only be rated after it was delivered, so the demo customer gets one
// DELIVERED order here; the demo does not have to place and deliver an order live.
//
// customer@crema.com gets order "INV-..." with three products:
//   - Sage The Bambino Plus: 5 stars and an APPROVED comment (shown on the product page)
//   - Hola Sol Turkish Coffee: 4 stars and a PENDING comment (the product manager approves it)
//   - Bialetti Moka Express: no review yet (the customer can rate it live)
// The order also has its delivery rows (completed), the payment and the invoice, so it looks
// like a real order in the order history, the delivery list and the invoice list.
//
// npm run db:seed runs 01_catalog_and_users first, which empties the order and review tables,
// so running the seed again always gives exactly this one demo order.
import { createHash } from 'node:crypto';
import { invoiceNumberFor } from '../../src/utils/invoicePdf.js';

export const DEMO_CUSTOMER_EMAIL = 'customer@crema.com';
export const DEMO_CARD_LAST4 = '4242';

export const demoOrderItems = [
  {
    serialNumber: 'CRM-EM-1005',
    quantity: 1,
    review: {
      rating: 5,
      comment: 'Heats up in seconds and the milk wand makes silky foam. Perfect for a small kitchen.',
      commentStatus: 'APPROVED',
    },
  },
  {
    serialNumber: 'CRM-CF-7004',
    quantity: 2,
    review: {
      rating: 4,
      comment: 'Fine grind and a rich foam on top. I would buy a bigger bag next time.',
      commentStatus: 'PENDING',
    },
  },
  { serialNumber: 'CRM-FP-5001', quantity: 1, review: null },
];

const DAY = 24 * 60 * 60 * 1000;
const round2 = (n) => Math.round(n * 100) / 100;

export async function seed(knex) {
  const customer = await knex('users').where({ email: DEMO_CUSTOMER_EMAIL }).first('id', 'home_address');
  if (!customer) throw new Error(`${DEMO_CUSTOMER_EMAIL} is missing: run 01_catalog_and_users first`);

  const serials = demoOrderItems.map((item) => item.serialNumber);
  const products = await knex('products').whereIn('serial_number', serials).select('id', 'serial_number', 'price', 'cost');
  const productBySerial = Object.fromEntries(products.map((p) => [p.serial_number, p]));

  // Prices as they are in the catalog; cost is 50% of the price when it is not set (req 11).
  const lines = demoOrderItems.map((item) => {
    const product = productBySerial[item.serialNumber];
    if (!product) throw new Error(`Product ${item.serialNumber} is missing: run 01_catalog_and_users first`);
    const unitPrice = Number(product.price);
    const unitCost = product.cost == null ? round2(unitPrice * 0.5) : Number(product.cost);
    return { ...item, productId: product.id, unitPrice, unitCost };
  });
  const total = round2(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));

  // Ordered 10 days ago, delivered 5 days ago, reviewed 3 days ago.
  const now = Date.now();
  const orderedAt = new Date(now - 10 * DAY);
  const deliveredAt = new Date(now - 5 * DAY);
  const reviewedAt = new Date(now - 3 * DAY);

  const [order] = await knex('orders')
    .insert({
      user_id: customer.id,
      status: 'DELIVERED',
      total,
      delivery_address: customer.home_address,
      card_last4: DEMO_CARD_LAST4,
      created_at: orderedAt,
      updated_at: deliveredAt,
      delivered_at: deliveredAt,
    })
    .returning('id');

  const orderItems = await knex('order_items')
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
  const orderItemIdOf = Object.fromEntries(orderItems.map((row) => [row.product_id, row.id]));

  // One delivery row per item, all completed (the delivery list shows them as done).
  await knex('deliveries').insert(
    lines.map((line) => ({
      order_id: order.id,
      order_item_id: orderItemIdOf[line.productId],
      customer_id: customer.id,
      product_id: line.productId,
      quantity: line.quantity,
      total_price: round2(line.unitPrice * line.quantity),
      delivery_address: customer.home_address,
      completed: true,
    })),
  );

  // The payment and the invoice the checkout would have written (handbook 7.4).
  await knex('payments').insert({
    order_id: order.id,
    card_hash: createHash('sha256').update('crema-demo-seed-card').digest('hex'),
    card_last4: DEMO_CARD_LAST4,
    amount: total,
    status: 'APPROVED',
    bank_reference: 'BNK-DEMOSEED0001',
    created_at: orderedAt,
  });
  await knex('invoices').insert({
    order_id: order.id,
    invoice_number: invoiceNumberFor(order.id),
    total,
    created_at: orderedAt,
  });

  // The reviews: the rating counts at once, the comment shows only when APPROVED.
  const reviews = lines
    .filter((line) => line.review)
    .map((line) => ({
      product_id: line.productId,
      user_id: customer.id,
      order_item_id: orderItemIdOf[line.productId],
      rating: line.review.rating,
      comment: line.review.comment,
      comment_status: line.review.commentStatus,
      created_at: reviewedAt,
      updated_at: reviewedAt,
    }));
  await knex('reviews').insert(reviews);
}
