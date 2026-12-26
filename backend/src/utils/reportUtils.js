// Sprint 4, SCRUM-121 (Murat): small pure helpers for the profit report (req 15, handbook 7.7).
// Nothing here runs a query, so every function can be unit tested without a database.

const DAY_MS = 24 * 60 * 60 * 1000;

const round2 = (value) => Math.round(value * 100) / 100;

// Every day from from to to as 'YYYY-MM-DD', both included.
export function daysBetween(from, to) {
  const days = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += DAY_MS) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

// sales = [{ day, revenue, cost }], refunds = [{ day, amount }], at most one row per day each.
// pg returns SUM() of a DECIMAL as a string. -> one { date, revenue, cost, profit } per day of
// the range; a day without sales is all zeros, so the chart has no gaps.
export function profitPerDay({ from, to, sales, refunds }) {
  const salesOn = new Map(sales.map((row) => [row.day, row]));
  const refundedOn = new Map(refunds.map((row) => [row.day, Number(row.amount)]));
  return daysBetween(from, to).map((date) => {
    const sale = salesOn.get(date);
    const revenue = round2(Number(sale?.revenue ?? 0) - (refundedOn.get(date) ?? 0));
    const cost = round2(Number(sale?.cost ?? 0));
    return { date, revenue, cost, profit: round2(revenue - cost) };
  });
}
