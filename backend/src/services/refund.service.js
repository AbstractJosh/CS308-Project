// Sprint 4 (Luis): refunds (req 16, handbook 7.5, 7.7).
// SCRUM-116, the customer asks:
// - Only for an item of the customer's own order, and only when that order is DELIVERED.
// - Only within 30 days of purchase (orders.created_at), handbook 7.5.
// - One request per order item (409 for a second one); it starts PENDING.
// SCRUM-117, the sales manager decides:
// - Only a PENDING request can be decided; the decision is final.
// - On approval, in one transaction: the units go back into stock and come off popularity.
//   The amount saved with the request (the price paid, with any discount) is the refund.
// - After the commit the customer gets an email with the amount. A failed email is logged
//   and does not undo the decision (like the invoice email at checkout).
import db from '../db/knex.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';
import { sendMail } from './email.service.js';
import {
  ADMIN_REFUND_COLUMNS,
  REFUND_COLUMNS,
  newRefundRow,
  refundApprovedEmail,
  refundProblem,
  toAdminRefund,
  toRefund,
} from '../utils/refundUtils.js';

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

// ----- SCRUM-117: the sales manager -----

// The admin row: the refund with its customer and the order's card. conn is db or a transaction.
function adminRefundRow(conn, id) {
  return conn('refund_requests as rr')
    .join('order_items as oi', 'oi.id', 'rr.order_item_id')
    .join('products as p', 'p.id', 'oi.product_id')
    .join('orders as o', 'o.id', 'oi.order_id')
    .join('users as u', 'u.id', 'rr.user_id')
    .select(ADMIN_REFUND_COLUMNS)
    .where('rr.id', id)
    .first();
}

// GET /admin/refunds?status=. Sales managers. Every request, newest first;
// status (PENDING, APPROVED or REJECTED) narrows the list.
export async function listRefunds(status) {
  const query = db('refund_requests as rr')
    .join('order_items as oi', 'oi.id', 'rr.order_item_id')
    .join('products as p', 'p.id', 'oi.product_id')
    .join('orders as o', 'o.id', 'oi.order_id')
    .join('users as u', 'u.id', 'rr.user_id')
    .select(ADMIN_REFUND_COLUMNS)
    .orderBy(NEWEST_FIRST);
  if (status) query.where('rr.status', status);
  return (await query).map(toAdminRefund);
}

// After the commit. Never throws; false when the email failed.
async function sendApprovedEmail(row) {
  try {
    await sendMail(refundApprovedEmail(row));
    return true;
  } catch (err) {
    console.error(`Refund email for request ${row.id} was not sent: ${err.message}`);
    return false;
  }
}

// PATCH /admin/refunds/:id { status: APPROVED | REJECTED }. Sales managers; managerId is
// the one deciding. -> { refund, emailSent }; emailSent is false for a rejection.
// The request row is locked first, so two managers deciding at once cannot both succeed
// (the second one gets 400) and the stock can only go back once.
export async function decideRefund(id, status, managerId) {
  const row = await db.transaction(async (trx) => {
    const request = await trx('refund_requests')
      .where({ id })
      .forUpdate()
      .first('id', 'status', 'order_item_id', 'quantity');
    if (!request) throw notFound('Refund request not found');
    if (request.status !== 'PENDING') {
      throw badRequest(`This refund request is already ${request.status}`);
    }

    await trx('refund_requests').where({ id }).update({
      status,
      decided_by: managerId,
      decided_at: trx.fn.now(),
      updated_at: trx.fn.now(),
    });

    if (status === 'APPROVED') {
      // The returned units are back in the store (req 16), and they were not really sold,
      // so they come off popularity too, like a cancelled order (never below 0).
      const item = await trx('order_items').where({ id: request.orderItemId }).first('product_id');
      await trx('products')
        .where({ id: item.productId })
        .update({
          quantity_in_stock: trx.raw('quantity_in_stock + ?', [request.quantity]),
          popularity: trx.raw('greatest(popularity - ?, 0)', [request.quantity]),
          updated_at: trx.fn.now(),
        });
    }
    return adminRefundRow(trx, id);
  });

  const emailSent = status === 'APPROVED' ? await sendApprovedEmail(row) : false;
  return { refund: toAdminRefund(row), emailSent };
}
