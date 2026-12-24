// SCRUM-156 (Luis): when the stock goes down, carts holding more are lowered and flagged once.
// The real cart, catalog and order services run on a small fake database that keeps rows in
// memory and really filters them, so the tests read the carts a customer would see.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const fake = vi.hoisted(() => {
  const state = { tables: {}, inTransaction: false, writesOutside: [] };
  const camel = (key) => key.replace(/_(\w)/g, (_, c) => c.toUpperCase());
  const toCamel = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [camel(k), v]));
  const same = (a, b) => a === b;

  function db(name) {
    const [table, alias] = name.split(' as ');
    const rows = () => (state.tables[table] ??= []);
    const tests = [];
    const col = (key) => key.split('.').pop();
    const found = () => rows().filter((row) => tests.every((test) => test(row)));
    const wrote = () => state.inTransaction || state.writesOutside.push(table);
    const q = {
      join: () => q, orderBy: () => q, forUpdate: () => q, forNoKeyUpdate: () => q,
      where(key, op, value) {
        if (typeof key === 'object') Object.entries(key).forEach(([k, v]) => q.where(k, v));
        // Joined columns: ct.user_id on cart lines, p.is_active on their products.
        else if (key === 'ct.user_id') tests.push((r) => state.tables.carts.find((c) => c.id === r.cart_id).user_id === op);
        else if (key.startsWith('p.') && alias !== 'p') tests.push((r) => state.tables.products.find((p) => p.id === r.product_id)[col(key)] === op);
        else if (value === undefined) tests.push((r) => same(r[col(key)], op));
        else if (op === '>') tests.push((r) => r[col(key)] > value);
        else if (op === '>=') tests.push((r) => r[col(key)] >= value);
        return q;
      },
      andWhere: (...args) => q.where(...args),
      whereIn(key, list) {
        tests.push((r) => (Array.isArray(list) ? list : list.rows().map((x) => x.id)).includes(r[col(key)]));
        return q;
      },
      rows: found,
      select: () => q,
      first: async () => (await q)[0],
      then: (resolve, reject) =>
        Promise.resolve(
          found().map((row) => {
            const product = alias && alias !== 'p' ? state.tables.products.find((p) => p.id === row.product_id) : {};
            return toCamel({ ...product, ...row, id: alias === 'ci' ? product.id : row.id, cart_quantity: row.quantity });
          }),
        ).then(resolve, reject),
      async update(data) {
        wrote();
        const hit = found();
        for (const row of hit) for (const [k, v] of Object.entries(data)) row[k] = typeof v === 'function' ? v(row[k]) : v;
        return hit.length;
      },
      del() {
        wrote();
        const hit = found();
        state.tables[table] = rows().filter((row) => !hit.includes(row));
        const done = Promise.resolve(hit.length);
        done.returning = async () => hit.map(toCamel);
        return done;
      },
      insert(data) {
        wrote();
        const list = [data].flat().map((row) => ({ id: rows().length + 100, ...row }));
        const add = () => (rows().push(...list), list.map(toCamel));
        return {
          returning: async () => add(),
          then: (resolve, reject) => Promise.resolve(add()).then(resolve, reject),
          onConflict: (keys) => ({
            ignore: async () => {},
            merge: async (columns) => {
              for (const row of list) {
                const old = rows().find((r) => keys.every((k) => r[k] === row[k]));
                if (old) columns.forEach((c) => (old[c] = row[c]));
                else rows().push(row);
              }
            },
          }),
        };
      },
    };
    return q;
  }
  db.fn = { now: () => 'now' };
  db.raw = (sql, [n] = []) => (sql.includes(' - ?') ? (old) => old - n : sql.includes(' + ?') ? (old) => old + n : sql);
  // All or nothing, like PostgreSQL: a throw puts the tables back.
  db.transaction = async (work) => {
    const before = structuredClone(state.tables);
    state.inTransaction = true;
    try {
      return await work(db);
    } catch (err) {
      state.tables = before;
      throw err;
    } finally {
      state.inTransaction = false;
    }
  };
  return { state, db };
});
vi.mock('../../src/db/knex.js', () => ({ default: fake.db }));

const { loadCart, removeItem } = await import('../../src/services/cart.service.js');
const { setStock, updateProduct } = await import('../../src/services/adminCatalog.service.js');
const { placeOrder } = await import('../../src/services/order.service.js');

const product = (id, name, stock) => ({
  id, name, model: `M-${id}`, serial_number: `S-${id}`, description: '', quantity_in_stock: stock, price: '100.00', cost: null,
  warranty_status: '', distributor: '', image_count: 1, popularity: 0, is_active: true,
});
const ANNA = 1;
const BORA = 2;
const quantities = (cart) => cart.items.map((item) => [item.productId, item.quantity]);
const lines = (cartId) => fake.state.tables.cart_items.filter((l) => l.cart_id === cartId).map((l) => [l.product_id, l.quantity]);

beforeEach(() => {
  fake.state.writesOutside = [];
  fake.state.tables = {
    products: [product(5, 'Moka Pot', 10), product(7, 'Kettle', 10)],
    carts: [{ id: 11, user_id: ANNA }, { id: 12, user_id: BORA }],
    cart_items: [
      { id: 1, cart_id: 11, product_id: 5, quantity: 5 },
      { id: 2, cart_id: 11, product_id: 7, quantity: 1 },
      { id: 3, cart_id: 12, product_id: 5, quantity: 2 },
    ],
    cart_lowered: [],
  };
});

describe('the product manager lowers the stock', () => {
  it('lowers only the lines above the new stock, in the same transaction', async () => {
    await setStock(5, 3);
    expect(lines(11)).toEqual([[5, 3], [7, 1]]);
    expect(lines(12)).toEqual([[5, 2]]);
    expect(fake.state.writesOutside).toEqual([]);
  });

  it('GET /cart tells the customer once, and only the customer it is about', async () => {
    await setStock(5, 3);
    const first = await loadCart(ANNA);
    expect(first.lowered).toEqual([{ productId: 5, name: 'Moka Pot', from: 5, to: 3 }]);
    expect(quantities(first.cart)).toEqual([[5, 3], [7, 1]]);
    expect((await loadCart(ANNA)).lowered).toEqual([]);
    expect((await loadCart(BORA)).lowered).toEqual([]);
  });

  it('removes the line at stock 0 and still names the product', async () => {
    await setStock(5, 0);
    const { cart, lowered } = await loadCart(ANNA);
    expect(quantities(cart)).toEqual([[7, 1]]);
    expect(lowered).toEqual([{ productId: 5, name: 'Moka Pot', from: 5, to: 0 }]);
  });

  it('lowered twice before the customer looks is one note, from what they last saw', async () => {
    await setStock(5, 4);
    await setStock(5, 1);
    expect((await loadCart(ANNA)).lowered).toEqual([{ productId: 5, name: 'Moka Pot', from: 5, to: 1 }]);
  });

  it('changes nothing when the stock goes up or still covers the carts', async () => {
    await setStock(5, 50);
    await setStock(5, 5);
    expect(lines(11)).toEqual([[5, 5], [7, 1]]);
    expect(fake.state.tables.cart_lowered).toEqual([]);
  });

  it('also works through the product edit form (PATCH /admin/products/:id)', async () => {
    await updateProduct(5, { quantityInStock: 1 });
    expect(lines(11)).toEqual([[5, 1], [7, 1]]);
    expect(lines(12)).toEqual([[5, 1]]);
  });

  it('forgets the note when the customer removes the product themselves', async () => {
    await setStock(5, 3);
    await removeItem(ANNA, 5);
    expect((await loadCart(ANNA)).lowered).toEqual([]);
  });
});

describe('a purchase takes the units', () => {
  const order = (userId, hooks) => placeOrder(userId, { deliveryAddress: 'Tuzla, Istanbul', cardLast4: '4242' }, hooks);

  it('lowers the other carts to what is left', async () => {
    fake.state.tables.products[0].quantity_in_stock = 5;
    await order(BORA); // buys 2 of 5
    expect(lines(11)).toEqual([[5, 3], [7, 1]]);
    expect(lines(12)).toEqual([]);
    expect((await loadCart(ANNA)).lowered).toEqual([{ productId: 5, name: 'Moka Pot', from: 5, to: 3 }]);
    expect((await loadCart(BORA)).lowered).toEqual([]);
  });

  it('leaves every cart alone when the bank rejects the card', async () => {
    fake.state.tables.products[0].quantity_in_stock = 5;
    const pay = async () => {
      throw new Error('rejected');
    };
    await expect(order(BORA, { pay })).rejects.toThrow('rejected');
    expect(lines(11)).toEqual([[5, 5], [7, 1]]);
    expect(fake.state.tables.cart_lowered).toEqual([]);
  });

  it('cannot be paid until the customer has seen the lowered cart (409)', async () => {
    await setStock(5, 3);
    await expect(order(ANNA)).rejects.toMatchObject({ status: 409, message: 'Moka Pot has only 3 left' });
    await loadCart(ANNA);
    await expect(order(ANNA)).resolves.toBeDefined();
  });
});
