import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { signToken } from '../../src/utils/jwt.js';

// SCRUM-75 (Luis): ratings and comments from the route all the way to the stored rows
// (req 5, handbook 7.7). Only the database is faked; the real routes, login and role checks,
// validators, review service and toReview run together. The fake keeps real rows in memory
// and really filters them, so a test shows what a customer or product manager would see:
//   1. only products from a DELIVERED order can be reviewed
//   2. a rating is a whole number from 1 to 5
//   3. a PENDING comment is hidden from the product page
//   4. the product manager approves or rejects comments
//   5. the average rating counts every rating, approved comment or not
const fake = vi.hoisted(() => {
  const state = {};

  // The rows each table name in review.service.js reads, with the column names it uses.
  const sources = {
    products: () => state.products,
    reviews: () => state.reviews,
    // order_items as oi joined with orders as o
    'order_items as oi': () =>
      state.orderItems.map((item) => {
        const order = state.orders.find((o) => o.id === item.order_id);
        return { 'oi.id': item.id, 'oi.product_id': item.product_id, 'o.user_id': order.user_id, 'o.status': order.status };
      }),
    // reviews as r joined with users as u and products as p
    'reviews as r': () =>
      state.reviews.map((r) => ({
        ...Object.fromEntries(Object.entries(r).map(([key, value]) => [`r.${key}`, value])),
        'u.name': state.users.find((u) => u.id === r.user_id).name,
        'p.name': state.products.find((p) => p.id === r.product_id).name,
      })),
  };

  // What pg sends back (already camelCase, like db/knex.js) for one row of a query.
  function output(table, rec, columns) {
    if (table === 'reviews as r') {
      return {
        id: rec['r.id'],
        productId: rec['r.product_id'],
        productName: rec['p.name'],
        customerName: rec['u.name'],
        rating: rec['r.rating'],
        comment: rec['r.comment'],
        commentStatus: rec['r.comment_status'],
        createdAt: rec['r.created_at'],
      };
    }
    return Object.fromEntries(columns.map((column) => [column.split('.').pop(), rec[column]]));
  }

  // pg: coalesce(round(avg(rating), 1), 0) comes back as a string, count(*)::int as a number.
  function summary(rows) {
    if (!rows.length) return { averageRating: '0', ratingCount: 0 };
    const average = rows.reduce((sum, r) => sum + r.rating, 0) / rows.length;
    return { averageRating: (Math.round(average * 10) / 10).toFixed(1), ratingCount: rows.length };
  }

  const thenable = (run) => ({ then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject) });

  function query(table) {
    const tests = [];
    const order = [];
    const rows = () => {
      const found = sources[table]().filter((rec) => tests.every((test) => test(rec)));
      return found.sort((a, b) => {
        for (const { column, order: dir } of order) {
          if (a[column] < b[column]) return dir === 'desc' ? 1 : -1;
          if (a[column] > b[column]) return dir === 'desc' ? -1 : 1;
        }
        return 0;
      });
    };
    const where = (column, value) => {
      if (typeof column === 'object') Object.entries(column).forEach(([key, v]) => where(key, v));
      else tests.push((rec) => rec[column] === value);
      return builder;
    };
    const builder = {
      join: () => builder,
      select: () => builder,
      where,
      andWhere: where,
      whereNotNull: (column) => {
        tests.push((rec) => rec[column] != null);
        return builder;
      },
      orderBy: (column, dir = 'asc') => {
        if (Array.isArray(column)) order.push(...column);
        else order.push({ column, order: dir });
        return builder;
      },
      first: (...columns) =>
        thenable(() => {
          if (columns.some((column) => column.raw)) return summary(rows());
          const rec = rows()[0];
          return rec && output(table, rec, columns);
        }),
      then: (resolve, reject) => thenable(() => rows().map((rec) => output(table, rec, []))).then(resolve, reject),
      insert: (row) => ({
        returning: () =>
          thenable(() => {
            // The two database rules of migration 006 the service leans on.
            if (state.reviews.some((r) => r.user_id === row.user_id && r.product_id === row.product_id)) {
              throw Object.assign(new Error('duplicate key value'), { code: '23505' });
            }
            if (!(row.rating >= 1 && row.rating <= 5)) throw new Error('reviews_rating_check');
            const id = state.nextId++;
            state.reviews.push({ id, ...row, created_at: new Date(Date.UTC(2026, 11, 1, 10, id)).toISOString() });
            return [{ id }];
          }),
      }),
      update: (patch) =>
        thenable(() => {
          const ids = rows().map((rec) => rec.id);
          state.reviews.filter((r) => ids.includes(r.id)).forEach((r) => Object.assign(r, patch));
          return ids.length;
        }),
    };
    return builder;
  }

  const db = (table) => query(table);
  db.raw = (sql) => ({ raw: sql });
  db.fn = { now: () => 'now()' };
  return { state, db };
});
vi.mock('../../src/db/knex.js', () => ({ default: fake.db }));

const { state } = fake;
const SAGE = 3;
const TURKISH_COFFEE = 4;
const bearer = (id, role = 'CUSTOMER') => ({ Authorization: `Bearer ${signToken({ id, role })}` });
const AYSE = 1;
const MEHMET = 3;
const ZEYNEP = 4;
const manager = bearer(2, 'PRODUCT_MANAGER');

// Gives the customer an order holding the product; returns the order so a test can move it on.
function order(userId, productId, status = 'DELIVERED') {
  const placed = { id: state.orders.length + 1, user_id: userId, status };
  state.orders.push(placed);
  state.orderItems.push({ id: 40 + state.orderItems.length + 1, order_id: placed.id, product_id: productId });
  return placed;
}

const review = (userId, productId, body) =>
  request(app).post(`/api/products/${productId}/reviews`).set(bearer(userId)).send(body);
const productPage = (productId, headers = {}) => request(app).get(`/api/products/${productId}/reviews`).set(headers);
const decide = (id, status, headers = manager) =>
  request(app).patch(`/api/admin/comments/${id}`).set(headers).send({ status });

beforeEach(() => {
  state.users = [
    { id: AYSE, name: 'Ayşe Yılmaz' },
    { id: 2, name: 'Product Manager' },
    { id: MEHMET, name: 'Mehmet Kaya' },
    { id: ZEYNEP, name: 'Zeynep Demir' },
  ];
  state.products = [
    { id: SAGE, name: 'Sage The Barista Express Impress', is_active: true },
    { id: TURKISH_COFFEE, name: 'Hola Sol Turkish Coffee 250 g', is_active: true },
  ];
  state.orders = [];
  state.orderItems = [];
  state.reviews = [];
  state.nextId = 100;
});

describe('1. only products from a delivered order can be reviewed', () => {
  it('refuses the review while the order is processing, in transit or cancelled, and takes it once delivered', async () => {
    const placed = order(AYSE, SAGE, 'PROCESSING');
    for (const status of ['PROCESSING', 'IN_TRANSIT', 'CANCELLED']) {
      placed.status = status;
      const res = await review(AYSE, SAGE, { rating: 5, comment: 'Great machine.' });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'You can only review products from a delivered order' });
    }
    expect(state.reviews).toEqual([]);

    placed.status = 'DELIVERED';
    const res = await review(AYSE, SAGE, { rating: 5, comment: 'Great machine.' });
    expect(res.status).toBe(201);
    expect(state.reviews).toEqual([expect.objectContaining({ user_id: AYSE, product_id: SAGE, order_item_id: 41 })]);
  });

  it("refuses a customer who never got the product, even when another customer's order was delivered", async () => {
    order(AYSE, SAGE);
    order(MEHMET, TURKISH_COFFEE);
    expect((await review(MEHMET, SAGE, { rating: 4 })).status).toBe(403);
    expect((await review(AYSE, TURKISH_COFFEE, { rating: 4 })).status).toBe(403);
    expect(state.reviews).toEqual([]);
  });

  it('lets each customer review a delivered product only once', async () => {
    order(AYSE, SAGE);
    order(AYSE, SAGE); // bought twice: still one review
    expect((await review(AYSE, SAGE, { rating: 5 })).status).toBe(201);
    const again = await review(AYSE, SAGE, { rating: 1, comment: 'Changed my mind.' });
    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: 'You have already reviewed this product' });
    expect(state.reviews).toHaveLength(1);
    expect(state.reviews[0].rating).toBe(5);
  });

  it('answers 404 for a product that was removed from the store', async () => {
    order(AYSE, SAGE);
    state.products[0].is_active = false;
    expect((await review(AYSE, SAGE, { rating: 5 })).status).toBe(404);
    expect((await productPage(SAGE)).status).toBe(404);
  });
});

describe('2. a rating is a whole number from 1 to 5', () => {
  it('takes the lowest and the highest rating', async () => {
    order(AYSE, SAGE);
    order(MEHMET, SAGE);
    const low = await review(AYSE, SAGE, { rating: 1 });
    const high = await review(MEHMET, SAGE, { rating: 5 });
    expect([low.status, high.status]).toEqual([201, 201]);
    expect(low.body.review).toMatchObject({ rating: 1, comment: null, status: null });
    expect(high.body.review).toMatchObject({ rating: 5, customerName: 'Mehmet Kaya' });
  });

  it.each([[0], [6], [-3], [3.5], ['4'], [null]])('refuses a rating of %j and stores nothing', async (rating) => {
    order(AYSE, SAGE);
    const res = await review(AYSE, SAGE, { rating, comment: 'Nice.' });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([{ field: 'rating', message: 'Choose a rating from 1 to 5 stars' }]);
    expect(state.reviews).toEqual([]);
  });

  it('refuses a missing rating, even with a comment', async () => {
    order(AYSE, SAGE);
    expect((await review(AYSE, SAGE, { comment: 'Only words.' })).status).toBe(400);
    expect(state.reviews).toEqual([]);
  });
});

describe('3. a pending comment is hidden from the product page', () => {
  it('stores a new comment as PENDING and shows it to nobody but its author', async () => {
    order(AYSE, SAGE);
    const res = await review(AYSE, SAGE, { rating: 4, comment: '  Lovely crema.  ' });
    expect(res.status).toBe(201);
    expect(res.body.review).toMatchObject({ comment: 'Lovely crema.', status: 'PENDING' });

    const guest = await productPage(SAGE);
    expect(guest.body).toEqual({ reviews: [], averageRating: 4, ratingCount: 1, myReview: null });

    const other = await productPage(SAGE, bearer(MEHMET));
    expect(other.body.reviews).toEqual([]);
    expect(other.body.myReview).toBeNull();

    const author = await productPage(SAGE, bearer(AYSE));
    expect(author.body.reviews).toEqual([]);
    expect(author.body.myReview).toMatchObject({ comment: 'Lovely crema.', status: 'PENDING' });
  });

  it('ignores a status sent by the customer, so nobody can approve their own comment', async () => {
    order(AYSE, SAGE);
    await review(AYSE, SAGE, { rating: 5, comment: 'Best ever!', status: 'APPROVED', comment_status: 'APPROVED' });
    expect(state.reviews[0].comment_status).toBe('PENDING');
    expect((await productPage(SAGE)).body.reviews).toEqual([]);
  });

  it('puts the pending comment in the product manager’s queue', async () => {
    order(AYSE, SAGE);
    await review(AYSE, SAGE, { rating: 4, comment: 'Lovely crema.' });
    const res = await request(app).get('/api/admin/comments?status=PENDING').set(manager);
    expect(res.status).toBe(200);
    expect(res.body.comments).toEqual([
      expect.objectContaining({
        productName: 'Sage The Barista Express Impress',
        customerName: 'Ayşe Yılmaz',
        comment: 'Lovely crema.',
        status: 'PENDING',
      }),
    ]);
  });
});

describe('4. the product manager approves or rejects comments', () => {
  it('shows a comment on the product page once approved, and hides it again when rejected', async () => {
    order(AYSE, SAGE);
    const { id } = (await review(AYSE, SAGE, { rating: 5, comment: 'Lovely crema.' })).body.review;

    const approved = await decide(id, 'APPROVED');
    expect(approved.status).toBe(200);
    expect(approved.body.comment).toMatchObject({ id, status: 'APPROVED' });
    expect((await productPage(SAGE)).body.reviews).toEqual([
      expect.objectContaining({ id, comment: 'Lovely crema.', customerName: 'Ayşe Yılmaz', status: 'APPROVED' }),
    ]);

    expect((await decide(id, 'REJECTED')).status).toBe(200);
    expect((await productPage(SAGE)).body.reviews).toEqual([]);
    expect((await request(app).get('/api/admin/comments?status=PENDING').set(manager)).body.comments).toEqual([]);
  });

  it('shows only the approved comments, newest first, and only on their own product', async () => {
    order(AYSE, SAGE);
    order(MEHMET, SAGE);
    order(ZEYNEP, SAGE);
    order(ZEYNEP, TURKISH_COFFEE);
    const first = (await review(AYSE, SAGE, { rating: 5, comment: 'First.' })).body.review;
    const second = (await review(MEHMET, SAGE, { rating: 3, comment: 'Second.' })).body.review;
    const third = (await review(ZEYNEP, SAGE, { rating: 4, comment: 'Third.' })).body.review;
    const coffee = (await review(ZEYNEP, TURKISH_COFFEE, { rating: 2, comment: 'Other product.' })).body.review;
    await decide(first.id, 'APPROVED');
    await decide(second.id, 'REJECTED');
    await decide(third.id, 'APPROVED');
    await decide(coffee.id, 'APPROVED');

    const page = await productPage(SAGE);
    expect(page.body.reviews.map((r) => r.comment)).toEqual(['Third.', 'First.']);
  });

  it('lets only a product manager decide', async () => {
    order(AYSE, SAGE);
    const { id } = (await review(AYSE, SAGE, { rating: 5, comment: 'Lovely crema.' })).body.review;
    expect((await decide(id, 'APPROVED', {})).status).toBe(401);
    expect((await decide(id, 'APPROVED', bearer(AYSE))).status).toBe(403);
    expect((await decide(id, 'APPROVED', bearer(9, 'SALES_MANAGER'))).status).toBe(403);
    expect((await request(app).get('/api/admin/comments').set(bearer(AYSE))).status).toBe(403);
    expect(state.reviews[0].comment_status).toBe('PENDING');
  });

  it('has nothing to approve for a rating without a comment', async () => {
    order(AYSE, SAGE);
    const { id } = (await review(AYSE, SAGE, { rating: 4, comment: '   ' })).body.review;
    expect(state.reviews[0]).toMatchObject({ comment: null, comment_status: null });
    expect((await request(app).get('/api/admin/comments').set(manager)).body.comments).toEqual([]);
    const res = await decide(id, 'APPROVED');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Comment not found' });
  });

  it('refuses to send a comment back to PENDING', async () => {
    order(AYSE, SAGE);
    const { id } = (await review(AYSE, SAGE, { rating: 4, comment: 'Lovely crema.' })).body.review;
    await decide(id, 'APPROVED');
    expect((await decide(id, 'PENDING')).status).toBe(400);
    expect(state.reviews[0].comment_status).toBe('APPROVED');
  });
});

describe('5. the average rating counts every rating, approved comment or not', () => {
  it('is 0 with no ratings yet', async () => {
    expect((await productPage(SAGE)).body).toEqual({ reviews: [], averageRating: 0, ratingCount: 0, myReview: null });
  });

  it('averages pending, approved, rejected and comment-free ratings alike, to 1 decimal', async () => {
    order(AYSE, SAGE);
    order(MEHMET, SAGE);
    order(ZEYNEP, SAGE);
    const approved = (await review(AYSE, SAGE, { rating: 5, comment: 'Approved.' })).body.review;
    const rejected = (await review(MEHMET, SAGE, { rating: 4, comment: 'Rejected.' })).body.review;
    await review(ZEYNEP, SAGE, { rating: 4 }); // a rating alone
    await decide(approved.id, 'APPROVED');
    await decide(rejected.id, 'REJECTED');

    const page = await productPage(SAGE);
    expect(page.body.averageRating).toBe(4.3); // (5 + 4 + 4) / 3 = 4.33
    expect(page.body.ratingCount).toBe(3);
    expect(page.body.reviews).toHaveLength(1);
  });

  it('counts a rating at once, before any comment is approved', async () => {
    order(AYSE, SAGE);
    order(MEHMET, SAGE);
    await review(AYSE, SAGE, { rating: 5, comment: 'Waiting.' });
    expect((await productPage(SAGE)).body).toMatchObject({ averageRating: 5, ratingCount: 1 });
    await review(MEHMET, SAGE, { rating: 2, comment: 'Also waiting.' });
    expect((await productPage(SAGE)).body).toMatchObject({ averageRating: 3.5, ratingCount: 2 });
  });

  it('keeps the ratings of each product apart', async () => {
    order(AYSE, SAGE);
    order(AYSE, TURKISH_COFFEE);
    await review(AYSE, SAGE, { rating: 5 });
    await review(AYSE, TURKISH_COFFEE, { rating: 1 });
    expect((await productPage(SAGE)).body).toMatchObject({ averageRating: 5, ratingCount: 1 });
    expect((await productPage(TURKISH_COFFEE)).body).toMatchObject({ averageRating: 1, ratingCount: 1 });
  });
});
