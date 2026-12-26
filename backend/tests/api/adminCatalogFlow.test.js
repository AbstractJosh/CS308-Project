import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { signToken } from '../../src/utils/jwt.js';

// SCRUM-79 (Murat): the product manager API from the route down to the database calls.
// The real routes, role check, body checks and adminCatalog service run; only the database
// is a fake that records every query and answers what each test tells it to.
const fake = vi.hoisted(() => {
  const state = { calls: [], answer: () => undefined };
  function db(table) {
    const call = { table, op: 'select', wheres: [], data: undefined };
    state.calls.push(call);
    const run = async () => state.answer(call);
    const builder = {
      join: () => builder,
      select: () => builder,
      orderBy: () => builder,
      forUpdate: () => builder,
      where: (column, value) => {
        call.wheres.push(typeof column === 'object' ? column : { [column]: value });
        return builder;
      },
      andWhere: (column, value) => builder.where(column, value),
      first: () => {
        call.op = 'first';
        return run();
      },
      count: () => {
        call.op = 'count';
        return builder;
      },
      insert: (data) => {
        call.op = 'insert';
        call.data = data;
        return builder;
      },
      returning: () => run(),
      update: (data) => {
        call.op = 'update';
        call.data = data;
        return run();
      },
      del: () => {
        call.op = 'delete';
        return run();
      },
      then: (resolve, reject) => run().then(resolve, reject),
    };
    return builder;
  }
  db.fn = { now: () => 'now()' };
  db.raw = (sql) => sql;
  db.transaction = (work) => work(db); // SCRUM-156: the stock update also lowers carts
  return { state, db };
});
vi.mock('../../src/db/knex.js', () => ({ default: fake.db }));

const PM = { Authorization: `Bearer ${signToken({ id: 2, role: 'PRODUCT_MANAGER' })}` };
const CUSTOMER = { Authorization: `Bearer ${signToken({ id: 1, role: 'CUSTOMER' })}` };

// One products row as knex gives it (camelCase, DECIMAL as strings).
const row = {
  id: 52,
  name: 'Bialetti Milk Frother Mini',
  model: 'MF-1',
  serialNumber: 'CRM-SV-9006',
  description: 'Small stovetop milk frother.',
  quantityInStock: 10,
  price: '1299.90',
  cost: '650.00',
  warrantyStatus: 'No warranty',
  distributor: 'Bialetti official distributor',
  imageCount: 1,
  popularity: 0,
  categoryId: 9,
  categoryName: 'Coffee Serving',
  categorySlug: 'coffee-serving',
};
const body = {
  name: 'Bialetti Milk Frother Mini',
  model: 'MF-1',
  serialNumber: 'CRM-SV-9006',
  description: 'Small stovetop milk frother.',
  categoryId: 9,
  price: 1299.9,
  cost: 650,
  quantityInStock: 10,
  warrantyStatus: 'No warranty',
  distributor: 'Bialetti official distributor',
};

const writes = () => fake.state.calls.filter((call) => ['insert', 'update', 'delete'].includes(call.op));

beforeEach(() => {
  fake.state.calls.length = 0;
  fake.state.answer = () => undefined;
});

describe('role check (req 17)', () => {
  it.each([
    ['post', '/api/admin/products', body],
    ['patch', '/api/admin/products/52/stock', { quantityInStock: 0 }],
    ['delete', '/api/admin/products/52', undefined],
    ['delete', '/api/admin/categories/7', undefined],
  ])('a customer gets 403 on %s %s and the database is never touched', async (method, path, sent) => {
    const res = await request(app)[method](path).set(CUSTOMER).send(sent);
    expect(res.status).toBe(403);
    expect(fake.state.calls).toEqual([]);
  });
});

describe('validation', () => {
  it('a bad product is refused before any database call', async () => {
    const res = await request(app)
      .post('/api/admin/products')
      .set(PM)
      .send({ ...body, price: -5, quantityInStock: 1.5, name: '' });
    expect(res.status).toBe(400);
    expect(res.body.details.map((detail) => detail.field).sort()).toEqual(['name', 'price', 'quantityInStock']);
    expect(fake.state.calls).toEqual([]);
  });

  it('an unknown category gives 400 and nothing is inserted', async () => {
    fake.state.answer = () => undefined; // the category lookup finds nothing
    const res = await request(app).post('/api/admin/products').set(PM).send({ ...body, categoryId: 999 });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'Category not found',
      details: [{ field: 'categoryId', message: 'Category not found' }],
    });
    expect(writes()).toEqual([]);
  });

  it('a serial number the database already has gives 409', async () => {
    fake.state.answer = (call) => {
      if (call.table === 'categories') return { id: 9 };
      if (call.op === 'insert') {
        throw Object.assign(new Error('duplicate key'), {
          code: '23505',
          constraint: 'products_serial_number_unique',
        });
      }
      return undefined;
    };
    const res = await request(app).post('/api/admin/products').set(PM).send(body);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('A product with this serial number already exists');
  });

  it('a new product is saved with snake_case columns, no photos and no sales yet', async () => {
    fake.state.answer = (call) => {
      if (call.table === 'categories') return { id: 9 };
      if (call.op === 'insert') return [{ id: 52 }];
      if (call.op === 'first') return row;
      return undefined;
    };
    const res = await request(app).post('/api/admin/products').set(PM).send(body);
    expect(res.status).toBe(201);
    expect(writes()[0].data).toEqual({
      name: 'Bialetti Milk Frother Mini',
      model: 'MF-1',
      serial_number: 'CRM-SV-9006',
      description: 'Small stovetop milk frother.',
      category_id: 9,
      price: 1299.9,
      list_price: 1299.9, // SCRUM-119
      discount_percent: 0,
      cost: 650,
      quantity_in_stock: 10,
      warranty_status: 'No warranty',
      distributor: 'Bialetti official distributor',
      image_count: 1,
      popularity: 0,
      is_active: true,
    });
    expect(res.body.product).toMatchObject({ id: 52, price: 1299.9, cost: 650, inStock: true });
  });
});

describe('stock update', () => {
  it('writes the new number to that one active product and answers it with inStock', async () => {
    fake.state.answer = (call) => {
      if (call.op === 'update') return 1;
      if (call.op === 'first') return { ...row, quantityInStock: 0 };
      if (call.table === 'cart_items') return []; // no cart holds this product
      return undefined;
    };
    const res = await request(app).patch('/api/admin/products/52/stock').set(PM).send({ quantityInStock: 0 });

    expect(res.status).toBe(200);
    expect(res.body.product).toMatchObject({ id: 52, quantityInStock: 0, inStock: false });
    const [update] = writes();
    expect(update.table).toBe('products');
    expect(update.wheres).toEqual([{ id: 52, is_active: true }]);
    expect(update.data).toEqual({ quantity_in_stock: 0, updated_at: 'now()' });
  });

  it('answers 404 for a removed or missing product', async () => {
    fake.state.answer = (call) => (call.op === 'update' ? 0 : undefined);
    const res = await request(app).patch('/api/admin/products/52/stock').set(PM).send({ quantityInStock: 5 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Product not found' });
  });
});

describe('removing a product', () => {
  it('hides it with is_active = false and never deletes the row', async () => {
    fake.state.answer = (call) => (call.op === 'update' ? 1 : undefined);
    const res = await request(app).delete('/api/admin/products/52').set(PM);
    expect(res.status).toBe(204);
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ op: 'update', table: 'products', data: { is_active: false } });
  });
});

describe('deleting a category', () => {
  it('answers 409 while products still point to it, and deletes nothing', async () => {
    fake.state.answer = (call) => {
      if (call.op === 'first') return { id: 7 };
      if (call.op === 'count') return [{ count: '6' }];
      return undefined;
    };
    const res = await request(app).delete('/api/admin/categories/7').set(PM);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'This category still has products' });
    expect(writes()).toEqual([]);
  });

  it('counts removed products too, because old orders still point to them', async () => {
    fake.state.answer = (call) => {
      if (call.op === 'first') return { id: 7 };
      if (call.op === 'count') return [{ count: '1' }];
      return undefined;
    };
    await request(app).delete('/api/admin/categories/7').set(PM);
    const count = fake.state.calls.find((call) => call.op === 'count');
    // Only the category is filtered on, not is_active.
    expect(count.wheres).toEqual([{ category_id: 7 }]);
  });

  it('deletes an empty category: 204', async () => {
    fake.state.answer = (call) => {
      if (call.op === 'first') return { id: 11 };
      if (call.op === 'count') return [{ count: '0' }];
      if (call.op === 'delete') return 1;
      return undefined;
    };
    const res = await request(app).delete('/api/admin/categories/11').set(PM);
    expect(res.status).toBe(204);
    expect(writes()).toEqual([expect.objectContaining({ op: 'delete', table: 'categories', wheres: [{ id: 11 }] })]);
  });

  it('still answers 409 if a product is added between the count and the delete', async () => {
    fake.state.answer = (call) => {
      if (call.op === 'first') return { id: 11 };
      if (call.op === 'count') return [{ count: '0' }];
      if (call.op === 'delete') throw Object.assign(new Error('foreign key'), { code: '23503' });
      return undefined;
    };
    const res = await request(app).delete('/api/admin/categories/11').set(PM);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'This category still has products' });
  });

  it('answers 404 for a category that does not exist', async () => {
    const res = await request(app).delete('/api/admin/categories/999').set(PM);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Category not found' });
  });
});

describe('cost stays private', () => {
  it('the admin list sends cost, the public product page never does', async () => {
    fake.state.answer = (call) => {
      if (call.op === 'first') return row;
      if (call.op === 'select') return [row];
      return undefined;
    };
    const admin = await request(app).get('/api/admin/products').set(PM);
    expect(admin.body.products[0].cost).toBe(650);

    const shop = await request(app).get('/api/products/52');
    expect(shop.status).toBe(200);
    expect(shop.body.product).not.toHaveProperty('cost');
  });
});
