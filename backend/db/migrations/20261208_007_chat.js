// Sprint 4 (Ulukan, SCRUM-123): live chat tables, as in handbook 6.3 (req 13).
// chat_attachments comes in Sprint 5. Contract in docs/API.md "Chat".
// Never edit this file once it is on develop; add a new migration instead.
export function up(knex) {
  return knex.schema
    .createTable('chat_conversations', (table) => {
      table.increments('id');
      // A logged-in customer's chat; null for a guest. Deleting a user deletes their chats.
      table.integer('customer_id').references('id').inTable('users').onDelete('CASCADE');
      // A guest's chat: the SHA-256 of the guest's random token (the token itself is never stored).
      table.string('guest_token', 64).unique();
      // The support agent who claimed it; null while it waits.
      table.integer('agent_id').references('id').inTable('users').onDelete('SET NULL');
      table
        .enu('status', ['WAITING', 'ACTIVE', 'CLOSED'], { useNative: true, enumName: 'chat_status' })
        .notNullable()
        .defaultTo('WAITING');
      table.timestamps(true, true);
      // Exactly one owner: a customer or a guest.
      table.check('(customer_id IS NULL) <> (guest_token IS NULL)', [], 'chat_conversations_one_owner');
    })
    // A customer has at most one chat that is not closed.
    .raw(
      'CREATE UNIQUE INDEX chat_conversations_one_open_per_customer ON chat_conversations (customer_id) ' +
        "WHERE status <> 'CLOSED'",
    )
    .createTable('chat_messages', (table) => {
      table.increments('id');
      table
        .integer('conversation_id')
        .notNullable()
        .references('id')
        .inTable('chat_conversations')
        .onDelete('CASCADE');
      // CUSTOMER covers guests too.
      table.enu('sender_type', ['CUSTOMER', 'AGENT'], { useNative: true, enumName: 'chat_sender_type' }).notNullable();
      // The customer or agent who wrote it; null for a guest.
      table.integer('sender_id').references('id').inTable('users').onDelete('SET NULL');
      table.text('body').notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['conversation_id', 'id']);
    });
}

// Drops only this migration's tables (messages first), then its enum types.
export function down(knex) {
  return knex.schema
    .dropTableIfExists('chat_messages')
    .dropTableIfExists('chat_conversations')
    .raw('DROP TYPE IF EXISTS chat_sender_type')
    .raw('DROP TYPE IF EXISTS chat_status');
}
