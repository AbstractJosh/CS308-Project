// Sprint 3 (Luis): small pure helpers for reviews (req 5, handbook 6.3, 7.7).
// Nothing here runs a query, so every function can be unit tested without a database.

export const COMMENT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

// Columns every review query selects. Reviews are read as "r", joined with
// "users as u" (the customer) and "products as p".
export const REVIEW_COLUMNS = [
  'r.id',
  'r.product_id',
  'p.name as product_name',
  'u.name as customer_name',
  'r.rating',
  'r.comment',
  'r.comment_status',
  'r.created_at',
];

// One row (keys already camelCase from db/knex.js) -> the Review JSON object.
// The same object for the product page (Sezin) and the comment approval page (Sidar):
// { id, productId, productName, customerName, rating, comment, status, createdAt }.
// status is the comment's state; comment and status are both null for a rating alone.
export function toReview(row) {
  return {
    id: row.id,
    productId: row.productId,
    productName: row.productName,
    customerName: row.customerName,
    rating: Number(row.rating),
    comment: row.comment ?? null,
    status: row.commentStatus ?? null,
    createdAt: row.createdAt,
  };
}

// The row to insert for a new review. A comment always starts PENDING (handbook 7.7);
// the rating counts at once. The comment is already trimmed by the validator.
export function newReviewRow({ userId, productId, orderItemId, rating, comment }) {
  const text = comment || null;
  return {
    user_id: userId,
    product_id: productId,
    order_item_id: orderItemId,
    rating,
    comment: text,
    comment_status: text ? 'PENDING' : null,
  };
}
