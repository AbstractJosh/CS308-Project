import { addDays } from './reportDates.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const SALES = [4199, 0, 12499, 1618, 27998, 5499, 8390];
const REFUND = 9000;

function fakeDay(date) {
  const n = Math.round(Date.parse(date) / DAY_MS);
  const sales = SALES[n % SALES.length] + (n % 3) * 1799;
  const revenue = sales - (n % 11 === 0 ? REFUND : 0);
  const cost = sales / 2;
  return { date, revenue, cost, profit: revenue - cost };
}

export const fakeReportsApi = {
  profit: async ({ from, to }) => {
    const days = [];
    for (let date = from; date <= to; date = addDays(date, 1)) days.push(fakeDay(date));
    return { days };
  },
};
