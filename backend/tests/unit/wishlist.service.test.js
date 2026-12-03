// SCRUM-84 (Ulukan): the wishlist service (SCRUM-80) on a small in-memory database, so no
// PostgreSQL is needed. The fake keeps the table's primary key (user_id, product_id): a second
// insert of the same pair fails unless the query says onConflict(user_id, product_id).ignore().
// The cancel rules (PROCESSING only, stock back, other users blocked) are in orderCancel.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const fake = vi.hoisted(() => {
  const state = { products: [], items: [] };
  const samePair = (a, b) => a.user_id === b.user_id && a.product_id === b.product_id;
  const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);

  // Rows come back camelCase, like db/knex.js does for the real database.
  const productRow = (p) => ({
    id: p.id,
    name: p.name,
    quantityInStock: 5,
    price: '1799.00',
    categoryId: 5,
    categoryName: 'French Press & Moka Pot',
    categorySlug: 'french-press-moka',
    averageRating: '0',
    ratingCount: 0,
  });

  function insertInto(row) {
    let conflict = null;
    const run = () => {
      if (!state.items.some((item) => samePair(item, row))) {
        state.items.push({ ...row, created_at: state.items.length });
        return;
      }
      const ignored = conflict?.ignore && String(conflict.columns) === 'user_id,product_id';
      if (!ignored) throw Object.assign(new Error('duplicate key value'), { code: '23505' });
    };
    const query = {
      onConflict: (columns) => {
        conflict = { columns };
        return { ignore: () => ((conflict.ignore = true), query) };
      },
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
    };
    return query;
  }

  // db('wishlist_items as w').join(...).join(...).where('w.user_id', id).andWhere('p.is_active', true)...
  function wishlistRead() {
    let userId;
    let activeOnly = false;
    const query = {
      join: () => query,
      select: () => query,
      orderBy: () => query,
      where: (column, value) => ((userId = column === 'w.user_id' ? value : userId), query),
      andWhere: (column, value) => ((activeOnly = column === 'p.is_active' && value === true), query),
      then: (resolve, reject) => {
        const rows = state.items
          .filter((item) => item.user_id === userId)
          .sort((a, b) => a.created_at - b.created_at)
          .map((item) => state.products.find((p) => p.id === item.product_id))
          .filter((p) => !activeOnly || p.is_active)
          .map(productRow);
        return Promise.resolve(rows).then(resolve, reject);
      },
    };
    return query;
  }

  const db = (table) => {
    if (table === 'wishlist_items as w') return wishlistRead();
    if (table === 'products') {
      return { where: (where) => ({ first: async () => state.products.find((p) => matches(p, where)) }) };
    }
    if (table === 'wishlist_items') {
      return {
        insert: insertInto,
        where: (where) => ({
          del: async () => {
            const before = state.items.length;
            state.items = state.items.filter((item) => !matches(item, where));
            return before - state.items.length;
          },
        }),
      };
    }
    throw new Error(`unexpected table ${table}`);
  };
  db.raw = (sql) => sql;
  return { state, db };
});
vi.mock('../../src/db/knex.js', () => ({ default: fake.db }));

const { getWishlist, addProduct, removeProduct } = await import('../../src/services/wishlist.service.js');

const ME = 7;
const OTHER = 8;
const ids = (products) => products.map((p) => p.id);

beforeEach(() => {
  fake.state.items = [];
  fake.state.products = [
    { id: 25, name: 'Bialetti Moka Express 1 Cup', is_active: true },
    { id: 40, name: 'Zassenhaus Manaos Hand Grinder', is_active: true },
    { id: 51, name: 'Removed product', is_active: false },
  ];
});

describe('wishlist service', () => {
  it('adding the same product twice keeps one row', async () => {
    await addProduct(ME, 25);
    const answer = await addProduct(ME, 25);
    expect(ids(answer)).toEqual([25]);
    expect(fake.state.items).toHaveLength(1);
  });

  it('answers the whole wishlist as Product objects, oldest first', async () => {
    await addProduct(ME, 40);
    const answer = await addProduct(ME, 25);
    expect(ids(answer)).toEqual([40, 25]);
    expect(answer[1]).toMatchObject({ name: 'Bialetti Moka Express 1 Cup', price: 1799, inStock: true });
    expect(answer[1].category).toEqual({ id: 5, name: 'French Press & Moka Pot', slug: 'french-press-moka' });
  });

  it('removes a product, and removing one that is not there is not an error', async () => {
    await addProduct(ME, 25);
    await addProduct(ME, 40);
    expect(ids(await removeProduct(ME, 25))).toEqual([40]);
    expect(ids(await removeProduct(ME, 25))).toEqual([40]);
  });

  it.each([
    ['a missing', 999],
    ['a removed', 51],
  ])('answers 404 for %s product and adds nothing', async (_, productId) => {
    await expect(addProduct(ME, productId)).rejects.toMatchObject({ status: 404, message: 'Product not found' });
    expect(fake.state.items).toEqual([]);
  });

  it("never shows or removes another user's products", async () => {
    await addProduct(ME, 25);
    await addProduct(OTHER, 40);
    expect(ids(await getWishlist(ME))).toEqual([25]);
    expect(ids(await getWishlist(OTHER))).toEqual([40]);

    expect(ids(await removeProduct(OTHER, 25))).toEqual([40]);
    expect(ids(await getWishlist(ME))).toEqual([25]);
  });

  it('hides a product the product manager removed after it was saved', async () => {
    await addProduct(ME, 25);
    await addProduct(ME, 40);
    fake.state.products[1].is_active = false;
    expect(ids(await getWishlist(ME))).toEqual([25]);
  });
});
