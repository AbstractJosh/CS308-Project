// Sprint 4 (Luis, SCRUM-116): a customer asks for a refund (req 16, handbook 7.5, 7.7).
// - Only for an item of the customer's own order, and only when that order is DELIVERED.
// - Only within 30 days of purchase (orders.created_at), handbook 7.5.
// - One request per order item (409 for a second one); it starts PENDING.
// Nothing else changes here: stock, money and the email come when a sales manager
// approves the request (SCRUM-117).
import db from '../db/knex.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';
import { REFUND_COLUMNS, newRefundRow, refundProblem, toRefund } from '../utils/refundUtils.js';

const UNIQUE_VIOLATION = '23505';
const NEWEST_FIRST = [
  { column: 'rr.created_at', order: 'desc' },
  { column: 'rr.id', order: 'desc' },
];

function refundsWithNames() {
  return db('refund_requests as rr')
    .join('order_items as oi', 'oi.id', 'rr.order_item_id')
    .join('products as p', 'p.id', 'oi.product_id')
    .select(REFUND_COLUMNS);
}

async function findRefund(id) {
  const row = await refundsWithNames().where('rr.id', id).first();
  return row ? toRefund(row) : null;
}

// POST /refunds { orderItemId, quantity? }. Customers only (checked by the route).
// quantity is optional: without it, every unit of the item is returned.
export async function createRefund(userId, { orderItemId, quantity }) {
  const item = await db('order_items as oi')
    .join('orders as o', 'o.id', 'oi.order_id')
    .where('oi.id', orderItemId)
    .first(
      'oi.id',
      'oi.quantity',
      'oi.unit_price',
      'o.user_id',
      'o.status as order_status',
      'o.created_at as ordered_at',
    );
  // Someone else's item is answered like a missing one, so ids of other orders stay hidden.
  if (!item || item.userId !== userId) throw notFound('Order item not found');

  const requested = quantity ?? item.quantity;
  const problem = refundProblem(item, requested);
  if (problem) throw badRequest(problem);

  const existing = await db('refund_requests').where({ order_item_id: orderItemId }).first('id');
  if (existing) throw conflict('A refund was already requested for this product');

  let id;
  try {
    [{ id }] = await db('refund_requests')
      .insert(newRefundRow({ userId, orderItemId, quantity: requested, unitPrice: item.unitPrice }))
      .returning('id');
  } catch (err) {
    // Two requests at the same time: the unique (order_item_id) keeps only one.
    if (err.code === UNIQUE_VIOLATION) throw conflict('A refund was already requested for this product');
    throw err;
  }
  return findRefund(id);
}

// GET /refunds. Customers only. The customer's own requests with any status, newest first.
export async function listMyRefunds(userId) {
  const rows = await refundsWithNames().where('rr.user_id', userId).orderBy(NEWEST_FIRST);
  return rows.map(toRefund);
}
