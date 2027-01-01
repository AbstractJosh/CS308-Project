// SCRUM-169 (Ulukan): checks the SQL that migration 012_chat_attachments generates against
// handbook 6.2. knex can build the SQL text without connecting, so no database is needed.
import { describe, it, expect } from 'vitest';
import knex from 'knex';
import { up, down } from '../../db/migrations/20261231_012_chat_attachments.js';

const db = knex({ client: 'pg' });
const upSql = up(db).toString();
const downSql = down(db).toString();

describe('migration 20261231_012_chat_attachments', () => {
  it('has the columns of handbook 6.2', () => {
    expect(upSql).toContain('create table "chat_attachments"');
    expect(upSql).toContain('"message_id" integer not null');
    expect(upSql).toContain('"file_name" varchar(255) not null');
    expect(upSql).toContain('"mime_type" varchar(100) not null');
    expect(upSql).toContain('"size_bytes" integer not null');
    expect(upSql).toContain('"storage_path" varchar(255) not null');
  });

  it('gives a message at most one file, deleted with the message', () => {
    expect(upSql).toContain('unique ("message_id")');
    expect(upSql).toContain('foreign key ("message_id") references "chat_messages" ("id") on delete CASCADE');
  });

  it('down drops only this table', () => {
    expect(downSql).toBe('drop table if exists "chat_attachments"');
  });
});
