import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as refundService from '../../src/services/refund.service.js';

// Sprint 4 (Luis, SCRUM-116, SCRUM-117): the refund rules in the service (req 16), without a database.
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
  db.raw = (sql, bindings) => ({ raw: sql, bindings });
  // A transaction runs its callback with the same fake, so its queries are recorded too.
  db.transaction = async (callback) => callback(db);
  return { default: db };
});

// SCRUM-117: the email is mocked; mail.fail makes the next email fail.
const mail = vi.hoisted(() => ({ sent: [], fail: false }));
vi.mock('../../src/services/email.service.js', () => ({
  sendMail: async (message) => {
    if (mail.fail) throw new Error('Invalid login');
    mail.sent.push(message);
    return { messageId: 'm1', previewUrl: null };
  },
}));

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
  mail.sent = [];
  mail.fail = false;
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

// ----- SCRUM-117: the sales manager -----

const adminRow = {
  ...refundRow,
  customerName: 'Demo Customer',
  customerEmail: 'customer@crema.com',
  cardLast4: '4242',
};

describe('listRefunds', () => {
  it('lists every request with its customer, newest first', async () => {
    fake.answers = { 'refund_requests as rr': [[adminRow]] };
    const refunds = await refundService.listRefunds();
    expect(refunds).toEqual([
      { ...refundRow, amount: 2599.8, customerName: 'Demo Customer', customerEmail: 'customer@crema.com' },
    ]);
    expect(refunds[0]).not.toHaveProperty('cardLast4');
    expect(callsOn('refund_requests as rr', 'where')).toEqual([]);
  });

  it('narrows the list by status', async () => {
    fake.answers = { 'refund_requests as rr': [[]] };
    await refundService.listRefunds('PENDING');
    expect(callsOn('refund_requests as rr', 'where')).toEqual([['where', 'rr.status', 'PENDING']]);
  });
});

describe('decideRefund', () => {
  const pending = { id: 5, status: 'PENDING', orderItemId: 41, quantity: 2 };

  it('approves: locks the request, records the manager, puts the stock back and emails the amount', async () => {
    fake.answers = {
      refund_requests: [pending, 1],
      order_items: [{ productId: 3 }],
      products: [1],
      'refund_requests as rr': [{ ...adminRow, status: 'APPROVED', decidedAt: NOW.toISOString() }],
    };
    const result = await refundService.decideRefund(5, 'APPROVED', 2);

    expect(callsOn('refund_requests', 'forUpdate')).toHaveLength(1);
    expect(callsOn('refund_requests', 'update')).toEqual([
      ['update', { status: 'APPROVED', decided_by: 2, decided_at: 'now()', updated_at: 'now()' }],
    ]);
    expect(callsOn('products', 'where')).toEqual([['where', { id: 3 }]]);
    expect(callsOn('products', 'update')).toEqual([
      [
        'update',
        {
          quantity_in_stock: { raw: 'quantity_in_stock + ?', bindings: [2] },
          popularity: { raw: 'greatest(popularity - ?, 0)', bindings: [2] },
          updated_at: 'now()',
        },
      ],
    ]);

    expect(result.emailSent).toBe(true);
    expect(result.refund).toMatchObject({ id: 5, status: 'APPROVED', amount: 2599.8 });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe('customer@crema.com');
    expect(mail.sent[0].subject).toBe('Your Crema & Co. refund of ₺2,599.80 was approved');
    expect(mail.sent[0].text).toContain('card ending in 4242');
  });

  it('rejects without touching the stock and without an email', async () => {
    fake.answers = {
      refund_requests: [pending, 1],
      'refund_requests as rr': [{ ...adminRow, status: 'REJECTED', decidedAt: NOW.toISOString() }],
    };
    const result = await refundService.decideRefund(5, 'REJECTED', 2);
    expect(result).toMatchObject({ emailSent: false, refund: { status: 'REJECTED' } });
    expect(callsOn('products', 'update')).toEqual([]);
    expect(mail.sent).toEqual([]);
  });

  it('keeps the approval when the email fails, and says so', async () => {
    mail.fail = true;
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    fake.answers = {
      refund_requests: [pending, 1],
      order_items: [{ productId: 3 }],
      products: [1],
      'refund_requests as rr': [{ ...adminRow, status: 'APPROVED' }],
    };
    const result = await refundService.decideRefund(5, 'APPROVED', 2);
    expect(result).toMatchObject({ emailSent: false, refund: { status: 'APPROVED' } });
    expect(errorLog).toHaveBeenCalledWith('Refund email for request 5 was not sent: Invalid login');
    errorLog.mockRestore();
  });

  it('answers 404 for a missing request', async () => {
    fake.answers = { refund_requests: [undefined] };
    await expect(refundService.decideRefund(99, 'APPROVED', 2)).rejects.toMatchObject({
      status: 404,
      message: 'Refund request not found',
    });
  });

  it('answers 400 for a request that was already decided, so the stock goes back only once', async () => {
    for (const status of ['APPROVED', 'REJECTED']) {
      fake.queries = [];
      fake.answers = { refund_requests: [{ ...pending, status }] };
      await expect(refundService.decideRefund(5, 'APPROVED', 2)).rejects.toMatchObject({
        status: 400,
        message: `This refund request is already ${status}`,
      });
      expect(callsOn('refund_requests', 'update')).toEqual([]);
      expect(callsOn('products', 'update')).toEqual([]);
    }
    expect(mail.sent).toEqual([]);
  });
});
