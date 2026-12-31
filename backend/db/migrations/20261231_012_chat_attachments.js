// Sprint 5 (Ulukan, SCRUM-169): the files sent in the live chat, as in handbook 6.2 (req 13).
// The file itself is on the disk (uploads/chat); this table says which message it belongs to.
// Never edit this file once it is on develop; add a new migration instead.
export function up(knex) {
  return knex.schema.createTable('chat_attachments', (table) => {
    table.increments('id');
    // One file per message.
    table.integer('message_id').notNullable().unique().references('id').inTable('chat_messages').onDelete('CASCADE');
    // The name on the sender's computer, for showing and saving it.
    table.string('file_name', 255).notNullable();
    // Found from the file's content, not what the browser said.
    table.string('mime_type', 100).notNullable();
    table.integer('size_bytes').notNullable();
    // The random name of the file inside uploads/chat; never sent to a client.
    table.string('storage_path', 255).notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
}

export function down(knex) {
  return knex.schema.dropTableIfExists('chat_attachments');
}
