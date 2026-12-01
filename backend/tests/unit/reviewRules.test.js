// Sprint 3 (Luis): the pure review helpers, the review validators and the rating columns
// that every Product gets (req 5, handbook 7.7). No database.
import { describe, it, expect, afterAll } from 'vitest';
import knex from 'knex';
import { newReviewRow, toReview } from '../../src/utils/reviewUtils.js';
import { PRODUCT_COLUMNS, ratingColumns, toProduct } from '../../src/utils/productQuery.js';
import {
  commentDecisionSchema,
  commentListQuerySchema,
  reviewCreateSchema,
} from '../../src/utils/validators.js';

const qb = knex({ client: 'pg' });
afterAll(() => qb.destroy());

describe('newReviewRow', () => {
  const base = { userId: 7, productId: 3, orderItemId: 41, rating: 4 };

  it('starts a comment as PENDING: it waits for a product manager', () => {
    expect(newReviewRow({ ...base, comment: 'Lovely crema.' })).toEqual({
      user_id: 7,
      product_id: 3,
      order_item_id: 41,
      rating: 4,
      comment: 'Lovely crema.',
      comment_status: 'PENDING',
    });
  });

  it('gives a rating alone no comment and no status', () => {
    expect(newReviewRow({ ...base, comment: null })).toMatchObject({ comment: null, comment_status: null });
    expect(newReviewRow({ ...base, comment: '' })).toMatchObject({ comment: null, comment_status: null });
  });
});

describe('toReview', () => {
  it('builds the Review shape shared by the product page and the comment approval page', () => {
    const row = {
      id: 12,
      productId: 9,
      productName: 'Jura E6 Piano Black',
      customerName: 'Demo Customer',
      rating: 5,
      comment: 'Great flat white.',
      commentStatus: 'APPROVED',
      createdAt: '2026-11-17T09:12:00.000Z',
    };
    expect(toReview(row)).toEqual({
      id: 12,
      productId: 9,
      productName: 'Jura E6 Piano Black',
      customerName: 'Demo Customer',
      rating: 5,
      comment: 'Great flat white.',
      status: 'APPROVED',
      createdAt: '2026-11-17T09:12:00.000Z',
    });
  });

  it('sends null, not undefined, for a rating without a comment', () => {
    const review = toReview({ id: 1, rating: 3, comment: null, commentStatus: null });
    expect(review.comment).toBeNull();
    expect(review.status).toBeNull();
  });
});

describe('reviewCreateSchema', () => {
  it.each([1, 2, 3, 4, 5])('accepts rating %i', (rating) => {
    expect(reviewCreateSchema.safeParse({ rating }).success).toBe(true);
  });

  it.each([[0], [6], [4.5], ['5'], [null], [undefined]])('refuses rating %j', (rating) => {
    const result = reviewCreateSchema.safeParse({ rating });
    expect(result.success).toBe(false);
    expect(result.error.issues[0].message).toBe('Choose a rating from 1 to 5 stars');
  });

  it('trims the comment and treats a blank or missing one as none', () => {
    expect(reviewCreateSchema.parse({ rating: 5, comment: '  Nice.  ' }).comment).toBe('Nice.');
    expect(reviewCreateSchema.parse({ rating: 5, comment: '   ' }).comment).toBeNull();
    expect(reviewCreateSchema.parse({ rating: 5, comment: null }).comment).toBeNull();
    expect(reviewCreateSchema.parse({ rating: 5 }).comment).toBeNull();
  });

  it('allows up to 1000 characters, like the form', () => {
    expect(reviewCreateSchema.safeParse({ rating: 5, comment: 'a'.repeat(1000) }).success).toBe(true);
    const result = reviewCreateSchema.safeParse({ rating: 5, comment: 'a'.repeat(1001) });
    expect(result.error.issues[0].message).toBe('Comments can be at most 1000 characters');
  });

  it('drops unknown fields, so a status in the body never reaches the service', () => {
    expect(reviewCreateSchema.parse({ rating: 5, comment: 'x', status: 'APPROVED' })).toEqual({
      rating: 5,
      comment: 'x',
    });
  });
});

describe('comment approval schemas', () => {
  it('lets the product manager only approve or reject', () => {
    expect(commentDecisionSchema.safeParse({ status: 'APPROVED' }).success).toBe(true);
    expect(commentDecisionSchema.safeParse({ status: 'REJECTED' }).success).toBe(true);
    expect(commentDecisionSchema.safeParse({ status: 'PENDING' }).success).toBe(false);
  });

  it('filters the list by any comment status, or none', () => {
    expect(commentListQuerySchema.parse({})).toEqual({});
    expect(commentListQuerySchema.parse({ status: 'PENDING' })).toEqual({ status: 'PENDING' });
    expect(commentListQuerySchema.safeParse({ status: 'pending' }).success).toBe(false);
  });
});

describe('ratingColumns (average rating on every Product)', () => {
  const sql = qb('products as p').select([...PRODUCT_COLUMNS, ...ratingColumns(qb)]).toString();

  it('averages every rating of the product, approved comment or not, to 1 decimal', () => {
    expect(sql).toContain(
      '(select coalesce(round(avg(r.rating), 1), 0) from reviews r where r.product_id = p.id) as average_rating',
    );
    expect(sql).not.toMatch(/comment_status/);
  });

  it('counts the ratings of the product', () => {
    expect(sql).toContain('(select count(*) from reviews r where r.product_id = p.id)::int as rating_count');
  });

  it('turns them into numbers on the Product (pg returns ROUND() as a string)', () => {
    const product = toProduct({ price: '10.00', quantityInStock: 1, averageRating: '4.3', ratingCount: 7 });
    expect(product.averageRating).toBe(4.3);
    expect(product.ratingCount).toBe(7);
  });
});
