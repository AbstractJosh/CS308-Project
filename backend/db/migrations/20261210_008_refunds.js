// Sprint 4 (Luis, SCRUM-116): refund_requests, as in handbook 6.3 and 7.7 (req 16).
// A customer asks for a refund of one delivered order item within 30 days of delivery.
// The request waits as PENDING until a sales manager approves or rejects it (SCRUM-117).
// Number 008 because the chat migration (SCRUM-123) is 007.
// Never edit this file once it is on develop; add a new migration instead.

const REFUND_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

export function up(knex) {
  return knex.schema.createTable('refund_requests', (table) => {
    table.increments('id');
    // The delivered order item that is returned. No cascade: orders are never deleted.
    table.integer('order_item_id').notNullable().references('id').inTable('order_items');
    // The customer who asked. Deleting a user deletes their requests, like their reviews.
    table.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    // How many of the item's units are returned (1 to the quantity bought).
    table.integer('quantity').notNullable();
    // The money to give back: unit_price paid at checkout x quantity, so a discount
    // at purchase time stays in the refund after the campaign ends (req 16).
    table.decimal('amount', 10, 2).notNullable();
    // Native PostgreSQL enum, like order_status and review_comment_status.
    table
      .enu('status', REFUND_STATUSES, { useNative: true, enumName: 'refund_status' })
      .notNullable()
      .defaultTo('PENDING');
    // The sales manager who decided and when (SCRUM-117). Both null while PENDING.
    table.integer('decided_by').nullable().references('id').inTable('users');
    table.timestamp('decided_at', { useTz: true }).nullable();
    table.timestamps(true, true); // created_at, updated_at, default now

    table.check('quantity > 0', [], 'refund_requests_quantity_check');
    table.check('amount >= 0', [], 'refund_requests_amount_check');
    // A decision always has a time and a pending request never has one.
    table.check(
      "(status = 'PENDING') = (decided_at is null)",
      [],
      'refund_requests_decided_check',
    );
    // One request per order item: a second one (even after a rejection) is a 409.
    table.unique(['order_item_id']);
    // The customer's own list (GET /refunds) and the sales manager's queue read by these.
    table.index(['user_id']);
    table.index(['status']);
  });
}

// Drops only this migration's table, then its enum type.
export function down(knex) {
  return knex.schema.dropTableIfExists('refund_requests').raw('DROP TYPE IF EXISTS refund_status');
}
