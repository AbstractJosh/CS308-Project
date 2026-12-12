import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as refundService from '../../src/services/refund.service.js';

// Sprint 4 (Luis, SCRUM-116): the refund rules in the service (req 16), without a database.
// db is a fake that records every query and answers from a queue per table, like
// review.service.test.js: answers['refund_requests'] = [first answer, second answer, ...].
const fake = vi.hoisted(() => ({ queries: [], answers: {} }));

vi.mock('../../src/db/knex.js', () => {
  function builder(table) {
    const query = { table, calls: [] };
    fake.queries.push(query);
    const answer = async () => {
      const queue = fake.answers[table] || [];
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return next;
    };
    const chain = new Proxy(
      {},
      {
        get(_, name) {
          if (name === 'then') return (resolve, reject) => answer().then(resolve, reject);
          return (...args) => {
            query.calls.push([name, ...args]);
            if (['first', 'returning', 'update'].includes(name)) {
              return { then: (resolve, reject) => answer().then(resolve, reject) };
            }
            return chain;
          };
        },
      },
    );
    return chain;
  }
  const db = (table) => builder(table);
  db.fn = { now: () => 'now()' };
  return { default: db };
});

const NOW = new Date('2026-12-10T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

// The order item as the first query returns it (camelCase, like db/knex.js).
const item = {
  id: 41,
  quantity: 2,
  unitPrice: '1299.90',
  userId: 7,
  orderStatus: 'DELIVERED',
  deliveredAt: new Date(NOW.getTime() - 5 * DAY),
};

const refundRow = {
  id: 5,
  orderId: 12,
  orderItemId: 41,
  productId: 3,
  productName: 'Bialetti Moka Express',
  quantity: 2,
  amount: '2599.80',
  status: 'PENDING',
  createdAt: NOW.toISOString(),
  decidedAt: null,
};

const callsOn = (table, name) =>
  fake.queries.filter((q) => q.table === table).flatMap((q) => q.calls.filter((c) => c[0] === name));

beforeEach(() => {
  fake.queries = [];
  fake.answers = {};
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createRefund', () => {
  it('saves a PENDING request for every unit when no quantity is given', async () => {
    fake.answers = {
      'order_items as oi': [item],
      refund_requests: [undefined, [{ id: 5 }]],
      'refund_requests as rr': [refundRow],
    };
    const refund = await refundService.createRefund(7, { orderItemId: 41 });
    expect(refund).toEqual({ ...refundRow, amount: 2599.8 });
    expect(callsOn('refund_requests', 'insert')).toEqual([
      ['insert', { order_item_id: 41, user_id: 7, quantity: 2, amount: 2599.8, status: 'PENDING' }],
    ]);
  });

  it('refunds only the units asked for, at the price paid', async () => {
    fake.answers = {
      'order_items as oi': [item],
      refund_requests: [undefined, [{ id: 5 }]],
      'refund_requests as rr': [{ ...refundRow, quantity: 1, amount: '1299.90' }],
    };
    await refundService.createRefund(7, { orderItemId: 41, quantity: 1 });
    expect(callsOn('refund_requests', 'insert')[0][1]).toMatchObject({ quantity: 1, amount: 1299.9 });
  });

  it("answers 404 for a missing item and for another customer's item", async () => {
    fake.answers = { 'order_items as oi': [undefined] };
    await expect(refundService.createRefund(7, { orderItemId: 999 })).rejects.toMatchObject({
      status: 404,
      message: 'Order item not found',
    });
    fake.answers = { 'order_items as oi': [{ ...item, userId: 8 }] };
    await expect(refundService.createRefund(7, { orderItemId: 41 })).rejects.toMatchObject({ status: 404 });
    expect(callsOn('refund_requests', 'insert')).toEqual([]);
  });

  it('answers 400 when the order is not delivered', async () => {
    fake.answers = { 'order_items as oi': [{ ...item, orderStatus: 'IN_TRANSIT', deliveredAt: null }] };
    await expect(refundService.createRefund(7, { orderItemId: 41 })).rejects.toMatchObject({
      status: 400,
      message: 'This order is IN_TRANSIT, so it cannot be refunded yet. Only delivered products can be returned',
    });
  });

  it('answers 400 after the 30 days', async () => {
    fake.answers = { 'order_items as oi': [{ ...item, deliveredAt: new Date(NOW.getTime() - 31 * DAY) }] };
    await expect(refundService.createRefund(7, { orderItemId: 41 })).rejects.toMatchObject({
      status: 400,
      message: 'Refunds are only possible within 30 days of delivery',
    });
  });

  it('answers 400 for more units than were bought', async () => {
    fake.answers = { 'order_items as oi': [item] };
    await expect(refundService.createRefund(7, { orderItemId: 41, quantity: 3 })).rejects.toMatchObject({
      status: 400,
      message: 'You bought only 2 of this product',
    });
  });

  it('answers 409 when the item already has a request', async () => {
    fake.answers = { 'order_items as oi': [item], refund_requests: [{ id: 4 }] };
    await expect(refundService.createRefund(7, { orderItemId: 41 })).rejects.toMatchObject({
      status: 409,
      message: 'A refund was already requested for this product',
    });
    expect(callsOn('refund_requests', 'insert')).toEqual([]);
  });

  it('answers 409 when two requests race and the unique index stops the second', async () => {
    const duplicate = Object.assign(new Error('duplicate key'), { code: '23505' });
    fake.answers = { 'order_items as oi': [item], refund_requests: [undefined, duplicate] };
    await expect(refundService.createRefund(7, { orderItemId: 41 })).rejects.toMatchObject({ status: 409 });
  });

  it('passes any other database error on', async () => {
    fake.answers = { 'order_items as oi': [item], refund_requests: [undefined, new Error('connection lost')] };
    await expect(refundService.createRefund(7, { orderItemId: 41 })).rejects.toThrow('connection lost');
  });
});

describe('listMyRefunds', () => {
  it("lists only the customer's own requests, newest first", async () => {
    fake.answers = { 'refund_requests as rr': [[refundRow]] };
    expect(await refundService.listMyRefunds(7)).toEqual([{ ...refundRow, amount: 2599.8 }]);
    expect(callsOn('refund_requests as rr', 'where')).toEqual([['where', 'rr.user_id', 7]]);
    expect(callsOn('refund_requests as rr', 'orderBy')[0][1][0]).toEqual({ column: 'rr.created_at', order: 'desc' });
  });
});
