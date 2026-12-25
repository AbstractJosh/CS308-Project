// SCRUM-122 (Murat): the numbers of the profit report (SCRUM-121, req 15). No database.
import { describe, it, expect } from 'vitest';
import { daysBetween, profitPerDay } from '../../src/utils/reportUtils.js';

describe('daysBetween', () => {
  it('includes both days and crosses a month and a leap day', () => {
    expect(daysBetween('2028-02-28', '2028-03-01')).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
    expect(daysBetween('2026-12-25', '2026-12-25')).toEqual(['2026-12-25']);
  });
});

describe('profitPerDay', () => {
  const range = { from: '2026-12-01', to: '2026-12-03' };

  it('gives revenue, cost and profit per day, with zeros for a day without sales', () => {
    const sales = [
      { day: '2026-12-01', revenue: '1000.00', cost: '600.00' },
      { day: '2026-12-03', revenue: '0.30', cost: '0.10' },
    ];
    expect(profitPerDay({ ...range, sales, refunds: [] })).toEqual([
      { date: '2026-12-01', revenue: 1000, cost: 600, profit: 400 },
      { date: '2026-12-02', revenue: 0, cost: 0, profit: 0 },
      { date: '2026-12-03', revenue: 0.3, cost: 0.1, profit: 0.2 },
    ]);
  });

  it('takes a refund off the revenue of the day it was approved, which can be a loss', () => {
    const sales = [{ day: '2026-12-01', revenue: '1000.00', cost: '600.00' }];
    const refunds = [
      { day: '2026-12-01', amount: '500.00' },
      { day: '2026-12-02', amount: '250.50' },
    ];
    const [first, second] = profitPerDay({ ...range, sales, refunds });
    expect(first).toEqual({ date: '2026-12-01', revenue: 500, cost: 600, profit: -100 });
    expect(second).toEqual({ date: '2026-12-02', revenue: -250.5, cost: 0, profit: -250.5 });
  });
});
