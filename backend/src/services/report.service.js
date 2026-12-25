// Sprint 4, SCRUM-121 (Murat): revenue, cost and profit per day (req 15, handbook 7.7).
// Contract: docs/API.md, "Revenue and profit report".
import db from '../db/knex.js';
import { profitPerDay } from '../utils/reportUtils.js';

// The Istanbul day of a timestamp column as 'YYYY-MM-DD' text, like the invoice list.
// Text, because pg would turn a date into a JavaScript Date in the server's time zone.
const istanbulDay = (column) => db.raw("to_char(?? AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD')", [column]);

// GET /admin/reports/profit?from=&to=, both days included.
// - Sales count on the day of the order, with the price paid and the cost saved on each order
//   item, so later price, discount and cost changes never change an old day.
// - Cancelled orders are left out: the money went back and the products were never sent.
// - An approved refund lowers the revenue on the day it was approved. The cost stays (handbook 7.7).
export async function getProfitReport({ from, to }) {
  const orderDay = istanbulDay('o.created_at');
  const refundDay = istanbulDay('rr.decided_at');
  const [sales, refunds] = await Promise.all([
    db('order_items as oi')
      .join('orders as o', 'o.id', 'oi.order_id')
      .whereNot('o.status', 'CANCELLED')
      .whereBetween(orderDay, [from, to])
      .groupBy(orderDay)
      .select({ day: orderDay })
      .sum({ revenue: db.raw('oi.unit_price * oi.quantity'), cost: db.raw('oi.unit_cost * oi.quantity') }),
    db('refund_requests as rr')
      .where('rr.status', 'APPROVED')
      .whereBetween(refundDay, [from, to])
      .groupBy(refundDay)
      .select({ day: refundDay })
      .sum({ amount: 'rr.amount' }),
  ]);
  return profitPerDay({ from, to, sales, refunds });
}
