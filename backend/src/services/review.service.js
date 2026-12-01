// Sprint 3 (Luis): ratings and comments (req 5, handbook 7.7, 8.4).
// - Only a customer with the product in a DELIVERED order can review it (403 otherwise).
// - One review per customer and product (409 for a second one).
// - The rating counts in the average at once; the comment stays PENDING until a product
//   manager approves it, and only APPROVED comments are shown on the product page.
import db from '../db/knex.js';
import { conflict, forbidden, notFound } from '../utils/httpError.js';
import { REVIEW_COLUMNS, newReviewRow, toReview } from '../utils/reviewUtils.js';

const UNIQUE_VIOLATION = '23505';
const NEWEST_FIRST = [
  { column: 'r.created_at', order: 'desc' },
  { column: 'r.id', order: 'desc' },
];

function reviewsWithNames() {
  return db('reviews as r')
    .join('users as u', 'u.id', 'r.user_id')
    .join('products as p', 'p.id', 'r.product_id')
    .select(REVIEW_COLUMNS);
}

async function findReview(id) {
  const row = await reviewsWithNames().where('r.id', id).first();
  return row ? toReview(row) : null;
}

async function checkActiveProduct(productId) {
  const product = await db('products').where({ id: productId, is_active: true }).first('id');
  if (!product) throw notFound('Product not found');
}

// GET /products/:id/reviews. Anyone; viewerId is the logged-in user's id or undefined.
// -> { reviews, averageRating, ratingCount, myReview }
// reviews: APPROVED comments only, newest first. averageRating and ratingCount use every
// rating. myReview: the viewer's own review (any status) or null.
export async function listProductReviews(productId, viewerId) {
  await checkActiveProduct(productId);
  const [summary, approved, mine] = await Promise.all([
    db('reviews')
      .where('product_id', productId)
      .first(
        db.raw('coalesce(round(avg(rating), 1), 0) as average_rating'),
        db.raw('count(*)::int as rating_count'),
      ),
    reviewsWithNames()
      .where('r.product_id', productId)
      .andWhere('r.comment_status', 'APPROVED')
      .orderBy(NEWEST_FIRST),
    viewerId
      ? reviewsWithNames().where('r.product_id', productId).andWhere('r.user_id', viewerId).first()
      : null,
  ]);
  return {
    reviews: approved.map(toReview),
    averageRating: Number(summary?.averageRating ?? 0),
    ratingCount: Number(summary?.ratingCount ?? 0),
    myReview: mine ? toReview(mine) : null,
  };
}

// POST /products/:id/reviews { rating, comment }. Customers only (checked by the route).
export async function createReview(userId, productId, { rating, comment }) {
  await checkActiveProduct(productId);

  // The newest delivered order item with this product proves the customer bought and got it.
  const item = await db('order_items as oi')
    .join('orders as o', 'o.id', 'oi.order_id')
    .where({ 'o.user_id': userId, 'oi.product_id': productId, 'o.status': 'DELIVERED' })
    .orderBy('oi.id', 'desc')
    .first('oi.id');
  if (!item) throw forbidden('You can only review products from a delivered order');

  const existing = await db('reviews').where({ user_id: userId, product_id: productId }).first('id');
  if (existing) throw conflict('You have already reviewed this product');

  let id;
  try {
    [{ id }] = await db('reviews')
      .insert(newReviewRow({ userId, productId, orderItemId: item.id, rating, comment }))
      .returning('id');
  } catch (err) {
    // Two requests at the same time: the unique (user_id, product_id) keeps only one.
    if (err.code === UNIQUE_VIOLATION) throw conflict('You have already reviewed this product');
    throw err;
  }
  return findReview(id);
}

// GET /admin/comments?status=. Product managers. Every review that has a comment,
// newest first; status (PENDING, APPROVED or REJECTED) narrows the list.
export async function listComments(status) {
  const query = reviewsWithNames().whereNotNull('r.comment').orderBy(NEWEST_FIRST);
  if (status) query.andWhere('r.comment_status', status);
  return (await query).map(toReview);
}

// PATCH /admin/comments/:id { status: APPROVED | REJECTED }. Product managers.
// A decision can be changed later. A rating without a comment is not a comment: 404.
export async function decideComment(id, status) {
  const updated = await db('reviews')
    .where({ id })
    .whereNotNull('comment')
    .update({ comment_status: status, updated_at: db.fn.now() });
  if (!updated) throw notFound('Comment not found');
  return findReview(id);
}
