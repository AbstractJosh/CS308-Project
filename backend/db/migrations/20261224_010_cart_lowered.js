// Sprint 4 (Luis, SCRUM-156): which cart lines were lowered because the stock went down, and
// that the customer has not seen yet. GET /cart answers these rows once and deletes them.
// A table of its own and not a column on cart_items: a line lowered to 0 is removed, so it has
// no cart_items row left to keep the note on.
// Never edit this file once it is on develop; add a new migration instead.

export function up(knex) {
  return knex.schema.createTable('cart_lowered', (table) => {
    // Deleting a user deletes their cart, and with it these rows, like cart_items.
    table.integer('cart_id').notNullable().references('id').inTable('carts').onDelete('CASCADE');
    // No cascade: products are never deleted, only hidden with is_active = false.
    table.integer('product_id').notNullable().references('id').inTable('products');
    table.integer('from_quantity').notNullable(); // what the customer last saw
    table.integer('to_quantity').notNullable(); // what the cart holds now, 0 = removed
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    // One row per product: lowered twice before the customer looks is still one note.
    table.primary(['cart_id', 'product_id']);
    table.check('to_quantity >= 0 and from_quantity > to_quantity', [], 'cart_lowered_quantity_check');
  });
}

export function down(knex) {
  return knex.schema.dropTableIfExists('cart_lowered');
}
