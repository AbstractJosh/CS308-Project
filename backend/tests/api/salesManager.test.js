// SCRUM-122 (Murat): the sales manager API end to end (SCRUM-119, 120, 121; req 15, 17).
// The real routes, validators and services run; only the database and the email are fake.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

// Every query is noted in calls; answer(call) says what the database gives back.
const fake = vi.hoisted(() => {
  const state = { calls: [], answer: () => undefined };
  function db(table) {
    const call = { table: Object.values([table].flat())[0].split(' as ')[0], op: 'select', wheres: [] };
    state.calls.push(call);
    const builder = {};
    for (const name of ['join', 'select', 'orderBy', 'groupBy', 'sum']) builder[name] = () => builder;
    for (const name of ['where', 'andWhere', 'whereNot', 'whereBetween']) {
      builder[name] = (...args) => (call.wheres.push([name, ...args]), builder);
    }
    builder.forUpdate = () => ((call.locked = true), builder);
    builder.first = () => ((call.op = 'first'), builder);
    builder.update = (data) => ((call.op = 'update'), (call.data = data), builder);
    builder.then = (resolve, reject) => Promise.resolve(state.answer(call)).then(resolve, reject);
    return builder;
  }
  db.fn = { now: () => 'now()' };
  db.raw = (sql, bindings) => (bindings ? `${sql} ${bindings}` : sql);
  db.transaction = (work) => work(db);
  return { state, db };
});
vi.mock('../../src/db/knex.js', () => ({ default: fake.db }));
vi.mock('../../src/services/email.service.js', () => ({ sendMail: vi.fn(), sendInvoiceEmail: vi.fn() }));

const { default: app } = await import('../../src/app.js');
const { signToken } = await import('../../src/utils/jwt.js');
const { sendMail } = await import('../../src/services/email.service.js');

const bearer = (role) => ({ Authorization: `Bearer ${signToken({ id: 3, role })}` });
const SALES = bearer('SALES_MANAGER');
const updates = () => fake.state.calls.filter((call) => call.op === 'update');

let product;
let wishlist;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  sendMail.mockResolvedValue({});
  product = { id: 5, name: 'Moka Pot', price: '1000.00', listPrice: '1000.00', discountPercent: 0, quantityInStock: 4, cost: null };
  wishlist = [
    { name: 'Ayşe', email: 'ayse@example.com' },
    { name: 'Bora', email: 'bora@example.com' },
  ];
  fake.state.calls = [];
  fake.state.answer = (call) => {
    if (call.table === 'wishlist_items') return wishlist;
    if (call.table !== 'products') return [];
    if (call.op === 'update') {
      const { price, list_price: listPrice, discount_percent: discountPercent } = call.data;
      Object.assign(product, { price: String(price), listPrice: String(listPrice), discountPercent });
      return 1;
    }
    return { ...product };
  };
});
afterEach(() => vi.restoreAllMocks());

describe('role check (req 17)', () => {
  const routes = [
    ['patch', '/api/admin/products/5/price'],
    ['get', '/api/admin/reports/profit?from=2026-12-01&to=2026-12-02'],
  ];

  it.each(routes)('%s %s is for the sales manager only', async (method, path) => {
    expect((await request(app)[method](path).send({ discountPercent: 10 })).status).toBe(401);
    for (const role of ['CUSTOMER', 'PRODUCT_MANAGER', 'SUPPORT_AGENT']) {
      expect((await request(app)[method](path).set(bearer(role)).send({ discountPercent: 10 })).status).toBe(403);
    }
    expect(fake.state.calls).toEqual([]);
  });

  it('GET /admin/invoices is for both managers', async () => {
    const status = async (role) => (await request(app).get('/api/admin/invoices').set(bearer(role))).status;
    expect(await status('SALES_MANAGER')).toBe(200);
    expect(await status('PRODUCT_MANAGER')).toBe(200);
    expect(await status('CUSTOMER')).toBe(403);
    expect(await status('SUPPORT_AGENT')).toBe(403);
  });
});

describe('PATCH /api/admin/products/:id/price', () => {
  const setPrice = (body, id = 5) => request(app).patch(`/api/admin/products/${id}/price`).set(SALES).send(body);

  it('a discount sets the new price and emails every wishlist customer on their own', async () => {
    const res = await setPrice({ discountPercent: 20 });
    expect(res.status).toBe(200);
    expect(res.body.product).toMatchObject({ id: 5, price: 800, listPrice: 1000, discountPercent: 20 });
    expect(res.body.notified).toBe(2);
    expect(updates()[0].data).toMatchObject({ price: 800, list_price: 1000, discount_percent: 20 });
    expect(sendMail.mock.calls.map(([mail]) => mail.to)).toEqual(['ayse@example.com', 'bora@example.com']);
  });

  it('locks the product row before it reads the price', async () => {
    await setPrice({ discountPercent: 20 });
    expect(fake.state.calls[0]).toMatchObject({ table: 'products', op: 'first', locked: true });
  });

  it('sends no email when the discount is saved again or removed', async () => {
    await setPrice({ discountPercent: 20 });
    sendMail.mockClear();
    expect((await setPrice({ discountPercent: 20 })).body.notified).toBe(0);
    const removed = await setPrice({ discountPercent: 0 });
    expect(removed.body).toMatchObject({ notified: 0, product: { price: 1000, discountPercent: 0 } });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('keeps the new price when an email fails', async () => {
    sendMail.mockRejectedValueOnce(new Error('mail server down'));
    const res = await setPrice({ discountPercent: 20 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ notified: 1, product: { price: 800 } });
  });

  it.each([
    [{}, 'Send a price or a discount'],
    [{ discountPercent: 100 }, 'Discount must be a whole number from 0 to 99'],
    [{ discountPercent: -1 }, 'Discount must be a whole number from 0 to 99'],
    [{ discountPercent: 12.5 }, 'Discount must be a whole number from 0 to 99'],
    [{ discountPercent: '20' }, 'Discount must be a whole number from 0 to 99'],
    [{ listPrice: 0 }, 'Price must be more than 0'],
  ])('answers 400 for %o', async (body, message) => {
    const res = await setPrice(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
    expect(fake.state.calls).toEqual([]);
  });

  it('answers 404 for a missing or removed product and changes nothing', async () => {
    fake.state.answer = () => undefined;
    const res = await setPrice({ discountPercent: 20 }, 999);
    expect(res.status).toBe(404);
    expect(updates()).toEqual([]);
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/invoices for the sales manager', () => {
  it('filters by the date range, both days included', async () => {
    const res = await request(app).get('/api/admin/invoices?from=2026-12-01&to=2026-12-31').set(SALES);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ invoices: [] });
    expect(fake.state.calls[0].wheres.map(([, , sign, day]) => [sign, day])).toEqual([
      ['>=', '2026-12-01'],
      ['<=', '2026-12-31'],
    ]);
  });
});

describe('GET /api/admin/reports/profit', () => {
  const report = (query) => request(app).get(`/api/admin/reports/profit${query}`).set(SALES);

  it('answers revenue, cost and profit for every day', async () => {
    fake.state.answer = (call) =>
      call.table === 'order_items'
        ? [{ day: '2026-12-01', revenue: '1000.00', cost: '500.00' }]
        : [{ day: '2026-12-02', amount: '200.00' }];
    const res = await report('?from=2026-12-01&to=2026-12-02');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      days: [
        { date: '2026-12-01', revenue: 1000, cost: 500, profit: 500 },
        { date: '2026-12-02', revenue: -200, cost: 0, profit: -200 },
      ],
    });
  });

  it('leaves out cancelled orders and counts only approved refunds', async () => {
    fake.state.answer = () => [];
    await report('?from=2026-12-01&to=2026-12-02');
    const wheres = (table) => fake.state.calls.find((call) => call.table === table).wheres;
    expect(wheres('order_items')).toContainEqual(['whereNot', 'o.status', 'CANCELLED']);
    expect(wheres('refund_requests')).toContainEqual(['where', 'rr.status', 'APPROVED']);
  });

  it.each([
    ['', 'from is required'],
    ['?from=2026-12-01', 'to is required'],
    ['?from=2026-12-02&to=2026-12-01', 'from must not be after to'],
    ['?from=2026-02-30&to=2026-03-01', 'from must be a real date'],
    ['?from=2025-01-01&to=2026-01-02', 'The report can cover at most 366 days'],
  ])('answers 400 for "%s"', async (query, message) => {
    const res = await report(query);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  it('allows exactly 366 days', async () => {
    fake.state.answer = () => [];
    expect((await report('?from=2025-01-01&to=2026-01-01')).body.days).toHaveLength(366);
  });
});
