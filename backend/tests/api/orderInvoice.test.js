import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { signToken } from '../../src/utils/jwt.js';

// SCRUM-152 (Luis): the order answers carry invoice: { id, invoiceNumber } (req 4). The real
// routes and order service run; only the database is a fake that filters rows kept in memory.
const fake = vi.hoisted(() => {
  const state = { orders: [], invoices: [], queries: [] };
  const camel = (key) => key.replace(/_(\w)/g, (_, c) => c.toUpperCase());
  const db = (table) => {
    state.queries.push(table);
    let rows = state[table] ?? [];
    const q = {
      join: () => q,
      orderBy: () => q,
      select: () => q,
      where: (key, value) => {
        for (const [k, v] of Object.entries(typeof key === 'object' ? key : { [key]: value })) {
          rows = rows.filter((row) => row[camel(k)] === v);
        }
        return q;
      },
      whereIn: (key, values) => {
        rows = rows.filter((row) => values.includes(row[camel(key)]));
        return q;
      },
      first: async () => rows[0],
      then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    };
    return q;
  };
  return { state, db };
});
vi.mock('../../src/db/knex.js', () => ({ default: fake.db }));

const bearer = (id, role = 'CUSTOMER') => ({ Authorization: `Bearer ${signToken({ id, role })}` });
const get = (path, who) => request(app).get(path).set(who);
const order = (id, userId) => ({ id, userId, status: 'PROCESSING', total: '10.00', deliveryAddress: 'A', cardLast4: '4242', createdAt: 'x', deliveredAt: null });

beforeEach(() => {
  fake.state.orders = [order(12, 4), order(10, 4), order(9, 4), order(8, 5)];
  fake.state.invoices = [
    { id: 71, orderId: 9, invoiceNumber: 'INV-000009' },
    { id: 70, orderId: 12, invoiceNumber: 'INV-000012' },
    { id: 72, orderId: 8, invoiceNumber: 'INV-000008' },
  ];
  fake.state.queries = [];
});

describe('invoice in the order answers', () => {
  it('GET /orders/:id gives only the id and number of its own invoice', async () => {
    const res = await get('/api/orders/12', bearer(4));
    expect(res.status).toBe(200);
    expect(res.body.order.invoice).toEqual({ id: 70, invoiceNumber: 'INV-000012' });
  });

  it('GET /orders/:id gives null for an order without an invoice', async () => {
    expect((await get('/api/orders/10', bearer(4))).body.order.invoice).toBeNull();
  });

  it('GET /orders gives every order its invoice or null, with one invoice query for all of them', async () => {
    const res = await get('/api/orders', bearer(4));
    expect(res.body.orders.map((o) => [o.id, o.invoice?.id ?? null])).toEqual([[12, 70], [10, null], [9, 71]]);
    expect(fake.state.queries.filter((table) => table === 'invoices')).toHaveLength(1);
  });

  it('another customer gets 403 and no invoice', async () => {
    const res = await get('/api/orders/8', bearer(4));
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('INV-');
  });
});
