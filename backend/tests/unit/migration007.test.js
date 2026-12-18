// SCRUM-123 (Ulukan): checks the SQL that migration 007_chat generates against handbook 6.3.
// knex can build the SQL text without connecting, so no database is needed.
import { describe, it, expect } from 'vitest';
import knex from 'knex';
import { up, down } from '../../db/migrations/20261208_007_chat.js';

const db = knex({ client: 'pg' });
const upSql = up(db).toString();
const downSql = down(db).toString();

describe('migration 20261208_007_chat', () => {
  it('creates chat_conversations and chat_messages, and nothing else', () => {
    const created = [...upSql.matchAll(/create table "(\w+)"/g)].map((m) => m[1]);
    expect(created).toEqual(['chat_conversations', 'chat_messages']);
  });

  it('has the columns of handbook 6.3', () => {
    expect(upSql).toContain('"customer_id" integer');
    expect(upSql).toContain('"guest_token" varchar(64)');
    expect(upSql).toContain('"agent_id" integer');
    expect(upSql).toContain('"conversation_id" integer not null');
    expect(upSql).toContain('"sender_id" integer');
    expect(upSql).toContain('"body" text not null');
  });

  it('gives a chat exactly one owner and a customer one open chat', () => {
    expect(upSql).toContain('(customer_id IS NULL) <> (guest_token IS NULL)');
    expect(upSql).toContain('unique ("guest_token")');
    expect(upSql).toContain(
      "CREATE UNIQUE INDEX chat_conversations_one_open_per_customer ON chat_conversations (customer_id) WHERE status <> 'CLOSED'",
    );
  });

  it('only allows the statuses and sender types of the handbook', () => {
    expect(upSql).toContain(`create type "chat_status" as enum ('WAITING', 'ACTIVE', 'CLOSED')`);
    expect(upSql).toContain(`create type "chat_sender_type" as enum ('CUSTOMER', 'AGENT')`);
  });

  it('deletes messages with their chat and chats with their customer', () => {
    expect(upSql).toContain(
      'foreign key ("conversation_id") references "chat_conversations" ("id") on delete CASCADE',
    );
    expect(upSql).toContain('foreign key ("customer_id") references "users" ("id") on delete CASCADE');
    expect(upSql).toContain('foreign key ("agent_id") references "users" ("id") on delete SET NULL');
  });

  it('down drops both tables, messages first, then the enum types', () => {
    expect(downSql).toMatch(/drop table if exists "chat_messages".*drop table if exists "chat_conversations"/s);
    expect(downSql).toContain('DROP TYPE IF EXISTS chat_sender_type');
    expect(downSql).toContain('DROP TYPE IF EXISTS chat_status');
  });
});
