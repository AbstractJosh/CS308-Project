// Sprint 3 (Luis): reviews, as in handbook 6.3 and 7.7 (req 5).
// One row per customer and product: a rating (1 to 5) that counts at once, and an optional
// comment that stays PENDING until a product manager approves or rejects it.
// Never edit this file once it is on develop; add a new migration instead.

const COMMENT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

export function up(knex) {
  return knex.schema.createTable('reviews', (table) => {
    table.increments('id');
    // No cascade: products are never deleted, only hidden with is_active = false.
    table.integer('product_id').notNullable().references('id').inTable('products');
    // Deleting a user deletes their reviews, like their cart and wishlist.
    table.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    // The delivered order item that allowed this review (handbook 7.7: only delivered products).
    table.integer('order_item_id').notNullable().references('id').inTable('order_items');
    table.integer('rating').notNullable();
    table.string('comment', 1000).nullable();
    // Native PostgreSQL enum, like order_status. NULL when there is no comment.
    table
      .enu('comment_status', COMMENT_STATUSES, { useNative: true, enumName: 'review_comment_status' })
      .nullable();
    table.timestamps(true, true); // created_at, updated_at, default now

    table.check('rating between 1 and 5', [], 'reviews_rating_check');
    // A comment always has a status and a rating without a comment never has one.
    table.check(
      '(comment is null) = (comment_status is null)',
      [],
      'reviews_comment_status_check',
    );
    // One review per customer and product (handbook 6.3); a second one is a 409.
    table.unique(['user_id', 'product_id']);
    // The average on every product and the product page list read by product.
    table.index(['product_id']);
  });
}

// Drops only this migration's table, then its enum type.
export function down(knex) {
  return knex.schema.dropTableIfExists('reviews').raw('DROP TYPE IF EXISTS review_comment_status');
}
