import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as reviewService from '../../src/services/review.service.js';

// Sprint 3 (Luis): the review rules in the service (req 5, handbook 7.7), without a database.
// db is a fake that records every query and answers from a queue per table:
// answers['reviews as r'] = [first answer, second answer, ...].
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
            // Like knex, nothing runs until the query is awaited, so answers follow await order.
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
  db.raw = (sql) => ({ raw: sql });
  db.fn = { now: () => 'now()' };
  return { default: db };
});

const row = {
  id: 100,
  productId: 3,
  productName: 'Sage The Barista Express Impress',
  customerName: 'Demo Customer',
  rating: 4,
  comment: 'Lovely crema.',
  commentStatus: 'PENDING',
  createdAt: '2026-11-29T10:00:00.000Z',
};

const callsOn = (table, name) =>
  fake.queries.filter((q) => q.table === table).flatMap((q) => q.calls.filter((c) => c[0] === name));

beforeEach(() => {
  fake.queries = [];
  fake.answers = {};
});

describe('createReview', () => {
  it('saves the rating and a PENDING comment, linked to the delivered order item', async () => {
    fake.answers = {
      products: [{ id: 3 }],
      'order_items as oi': [{ id: 41 }],
      reviews: [undefined, [{ id: 100 }]],
      'reviews as r': [row],
    };
    const review = await reviewService.createReview(7, 3, { rating: 4, comment: 'Lovely crema.' });
    expect(review).toMatchObject({ id: 100, rating: 4, comment: 'Lovely crema.', status: 'PENDING' });
    expect(callsOn('reviews', 'insert')).toEqual([
      ['insert', { user_id: 7, product_id: 3, order_item_id: 41, rating: 4, comment: 'Lovely crema.', comment_status: 'PENDING' }],
    ]);
  });

  it('only counts order items of this customer, for this product, in a DELIVERED order', async () => {
    fake.answers = { products: [{ id: 3 }], 'order_items as oi': [undefined] };
    await expect(reviewService.createReview(7, 3, { rating: 5, comment: null })).rejects.toMatchObject({
      status: 403,
      message: 'You can only review products from a delivered order',
    });
    expect(callsOn('order_items as oi', 'where')).toEqual([
      ['where', { 'o.user_id': 7, 'oi.product_id': 3, 'o.status': 'DELIVERED' }],
    ]);
    expect(callsOn('reviews', 'insert')).toEqual([]);
  });

  it('answers 404 for a missing or removed product before anything else', async () => {
    fake.answers = { products: [undefined] };
    await expect(reviewService.createReview(7, 999, { rating: 5 })).rejects.toMatchObject({ status: 404 });
    expect(fake.queries.map((q) => q.table)).toEqual(['products']);
  });

  it('answers 409 when the customer already reviewed the product', async () => {
    fake.answers = { products: [{ id: 3 }], 'order_items as oi': [{ id: 41 }], reviews: [{ id: 5 }] };
    await expect(reviewService.createReview(7, 3, { rating: 5 })).rejects.toMatchObject({
      status: 409,
      message: 'You have already reviewed this product',
    });
    expect(callsOn('reviews', 'insert')).toEqual([]);
  });

  it('answers 409 when two requests race and the unique index refuses the second', async () => {
    const duplicate = Object.assign(new Error('duplicate key'), { code: '23505' });
    fake.answers = { products: [{ id: 3 }], 'order_items as oi': [{ id: 41 }], reviews: [undefined, duplicate] };
    await expect(reviewService.createReview(7, 3, { rating: 5 })).rejects.toMatchObject({ status: 409 });
  });
});

describe('listProductReviews', () => {
  it('shows only APPROVED comments, but averages and counts every rating', async () => {
    fake.answers = {
      products: [{ id: 3 }],
      reviews: [{ averageRating: '4.5', ratingCount: 2 }],
      'reviews as r': [[{ ...row, commentStatus: 'APPROVED' }]],
    };
    const answer = await reviewService.listProductReviews(3, undefined);
    expect(answer).toEqual({
      reviews: [expect.objectContaining({ id: 100, status: 'APPROVED' })],
      averageRating: 4.5,
      ratingCount: 2,
      myReview: null,
    });
    expect(callsOn('reviews as r', 'andWhere')).toContainEqual(['andWhere', 'r.comment_status', 'APPROVED']);
    // The summary query has no status filter: a PENDING comment's rating still counts.
    const summary = fake.queries.find((q) => q.table === 'reviews');
    expect(summary.calls.map((c) => c[0])).toEqual(['where', 'first']);
  });

  it("adds the viewer's own review, whatever its status", async () => {
    fake.answers = {
      products: [{ id: 3 }],
      reviews: [{ averageRating: '4.0', ratingCount: 1 }],
      'reviews as r': [[], row],
    };
    const answer = await reviewService.listProductReviews(3, 7);
    expect(answer.reviews).toEqual([]);
    expect(answer.myReview).toMatchObject({ id: 100, status: 'PENDING' });
  });

  it('answers 404 for a missing or removed product', async () => {
    fake.answers = { products: [undefined] };
    await expect(reviewService.listProductReviews(999)).rejects.toMatchObject({ status: 404 });
  });
});

describe('decideComment', () => {
  it('sets the status and answers the updated comment', async () => {
    fake.answers = { reviews: [1], 'reviews as r': [{ ...row, commentStatus: 'APPROVED' }] };
    const comment = await reviewService.decideComment(100, 'APPROVED');
    expect(comment.status).toBe('APPROVED');
    expect(callsOn('reviews', 'whereNotNull')).toEqual([['whereNotNull', 'comment']]);
  });

  it('answers 404 for a missing review or a rating without a comment', async () => {
    fake.answers = { reviews: [0] };
    await expect(reviewService.decideComment(100, 'REJECTED')).rejects.toMatchObject({
      status: 404,
      message: 'Comment not found',
    });
  });
});

describe('listComments', () => {
  it('lists only reviews with a comment, filtered by status when one is given', async () => {
    fake.answers = { 'reviews as r': [[row], [row]] };
    await reviewService.listComments('PENDING');
    await reviewService.listComments(undefined);
    expect(callsOn('reviews as r', 'whereNotNull')).toHaveLength(2);
    expect(callsOn('reviews as r', 'andWhere')).toEqual([['andWhere', 'r.comment_status', 'PENDING']]);
  });
});
