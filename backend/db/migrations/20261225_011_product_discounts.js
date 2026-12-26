// Sprint 4 (Murat, SCRUM-119): the sales manager's prices and discounts (req 15, handbook 6.3).
// list_price is the normal price, discount_percent the discount on it, and the price column
// stays what the customer pays now: price = list_price x (1 - discount_percent / 100).
// So the shop, the cart and the checkout keep reading price and show the new price by themselves.
// Number 011 because the lowered carts migration (Luis, SCRUM-156) is 010.
// Never edit this file once it is on develop; add a new migration instead.

export function up(knex) {
  return knex.schema
    .alterTable('products', (table) => {
      table.decimal('list_price', 10, 2).nullable();
      table.integer('discount_percent').notNullable().defaultTo(0);
    })
    // Existing products have no discount yet: their price is the list price.
    .raw('update "products" set "list_price" = "price"')
    .alterTable('products', (table) => {
      table.dropNullable('list_price');
      table.check('list_price >= 0', [], 'products_list_price_check');
      table.check('discount_percent between 0 and 99', [], 'products_discount_percent_check');
    });
}

// Without the columns there are no discounts, so every price goes back to the list price.
export function down(knex) {
  return knex.schema
    .raw('update "products" set "price" = "list_price"')
    .alterTable('products', (table) => {
      table.dropChecks(['products_list_price_check', 'products_discount_percent_check']);
      table.dropColumns('list_price', 'discount_percent');
    });
}
