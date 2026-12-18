// Sprint 4 (Luis, SCRUM-116, SCRUM-117): small pure helpers for refunds (req 16, handbook 7.5, 7.7).
// Nothing here runs a query, so every function can be unit tested without a database.
import { formatTRY } from './invoicePdf.js';

export const REFUND_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

// A refund can be asked for until 30 days after the purchase, counted from orders.created_at
// (handbook 7.5: "within 30 days of purchase"). The order must also be DELIVERED.
export const REFUND_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// Columns every refund query selects. Refunds are read as "rr", joined with
// "order_items as oi" and "products as p".
export const REFUND_COLUMNS = [
  'rr.id',
  'oi.order_id',
  'rr.order_item_id',
  'oi.product_id',
  'p.name as product_name',
  'rr.quantity',
  'rr.amount',
  'rr.status',
  'rr.created_at',
  'rr.decided_at',
];

// SCRUM-117: the sales manager's list also needs who asked. Refunds are joined with
// "users as u" (the customer) and "orders as o" (the card the money goes back to).
export const ADMIN_REFUND_COLUMNS = [
  ...REFUND_COLUMNS,
  'u.name as customer_name',
  'u.email as customer_email',
  'o.card_last4',
];

// The last moment a refund can be asked for, or null when the purchase time is missing.
export function refundDeadline(orderedAt) {
  if (!orderedAt) return null;
  const ordered = new Date(orderedAt);
  if (Number.isNaN(ordered.getTime())) return null;
  return new Date(ordered.getTime() + REFUND_WINDOW_DAYS * DAY_MS);
}

// The money given back: the unit price paid at checkout x quantity, rounded to cents.
// unitPrice comes from a decimal column, so it may be a string like "1299.90".
export function refundAmount(unitPrice, quantity) {
  return Math.round(Number(unitPrice) * 100 * quantity) / 100;
}

// The rule check for one order item, before anything is saved. item is
// { orderStatus, orderedAt, quantity } from the database; requested is the quantity asked for.
// Returns null when the refund may be asked for, or the error message for a 400.
export function refundProblem(item, requested, now = new Date()) {
  if (item.orderStatus !== 'DELIVERED') {
    return `This order is ${item.orderStatus}, so it cannot be refunded yet. Only delivered products can be returned`;
  }
  const deadline = refundDeadline(item.orderedAt);
  if (!deadline || now.getTime() > deadline.getTime()) {
    return `Refunds are only possible within ${REFUND_WINDOW_DAYS} days of purchase`;
  }
  if (requested > item.quantity) {
    return `You bought only ${item.quantity} of this product`;
  }
  return null;
}

// The row to insert for a new request. It always starts PENDING with no decision.
export function newRefundRow({ userId, orderItemId, quantity, unitPrice }) {
  return {
    order_item_id: orderItemId,
    user_id: userId,
    quantity,
    amount: refundAmount(unitPrice, quantity),
    status: 'PENDING',
  };
}

// One row (keys already camelCase from db/knex.js) -> the Refund JSON object:
// { id, orderId, orderItemId, productId, productName, quantity, amount, status, createdAt, decidedAt }.
export function toRefund(row) {
  return {
    id: row.id,
    orderId: row.orderId,
    orderItemId: row.orderItemId,
    productId: row.productId,
    productName: row.productName,
    quantity: Number(row.quantity),
    amount: Number(row.amount),
    status: row.status,
    createdAt: row.createdAt,
    decidedAt: row.decidedAt ?? null,
  };
}

// SCRUM-117: the Refund object plus the customer, for the sales manager's page.
// The card's last 4 digits are only used in the email, never sent to the page.
export function toAdminRefund(row) {
  return {
    ...toRefund(row),
    customerName: row.customerName,
    customerEmail: row.customerEmail,
  };
}

// SCRUM-117: the email to the customer once a refund is approved (req 16): the amount and
// where the money goes. row is an ADMIN_REFUND_COLUMNS row (camelCase).
export function refundApprovedEmail(row) {
  const amount = formatTRY(Number(row.amount));
  return {
    to: row.customerEmail,
    subject: `Your Crema & Co. refund of ${amount} was approved`,
    text:
      `Hi ${row.customerName},\n\n` +
      `We received your return of ${row.quantity} x ${row.productName} from order #${row.orderId}, ` +
      `and your refund was approved.\n` +
      `${amount} is refunded to your card ending in ${row.cardLast4}. ` +
      `This is the price you paid, including any discount at the time.\n\n` +
      `Crema & Co.`,
  };
}
