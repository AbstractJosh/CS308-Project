// Sprint 4 (Luis, SCRUM-116): checks the SQL that migration 008_refunds generates.
// knex can build the SQL text without connecting, so no database is needed.
import { describe, it, expect, afterAll } from 'vitest';
import knex from 'knex';
import { up, down } from '../../db/migrations/20261210_008_refunds.js';

const db = knex({ client: 'pg' });
afterAll(() => db.destroy());
const upSql = up(db).toString();
const downSql = down(db).toString();

describe('migration 20261210_008_refunds', () => {
  it('only creates the refund_requests table, with the columns of handbook 6.3', () => {
    const created = [...upSql.matchAll(/create table "(\w+)"/g)].map((m) => m[1]);
    expect(created).toEqual(['refund_requests']);
    expect(upSql).toContain('"order_item_id" integer not null');
    expect(upSql).toContain('"user_id" integer not null');
    expect(upSql).toContain('"quantity" integer not null');
    expect(upSql).toContain('"amount" decimal(10, 2) not null');
    expect(upSql).toContain(`"status" "refund_status" not null default 'PENDING'`);
    expect(upSql).toContain('"decided_by" integer null');
    expect(upSql).toContain('"decided_at" timestamptz null');
  });

  it('keeps status to PENDING, APPROVED or REJECTED with a native enum', () => {
    expect(upSql).toContain(`create type "refund_status" as enum ('PENDING', 'APPROVED', 'REJECTED')`);
  });

  it('lets the database refuse a zero quantity, a negative amount and a decision without a time', () => {
    expect(upSql).toContain('check (quantity > 0)');
    expect(upSql).toContain('check (amount >= 0)');
    expect(upSql).toContain(`check ((status = 'PENDING') = (decided_at is null))`);
  });

  it('keeps one request per order item', () => {
    expect(upSql).toContain('unique ("order_item_id")');
  });

  it('drops requests with their user, but never lets an order item or the deciding manager vanish under them', () => {
    expect(upSql).toContain('foreign key ("user_id") references "users" ("id") on delete CASCADE');
    expect(upSql).toMatch(/foreign key \("order_item_id"\) references "order_items" \("id"\)(?! on delete)/);
    expect(upSql).toMatch(/foreign key \("decided_by"\) references "users" \("id"\)(?! on delete)/);
  });

  it('down drops only the refund_requests table and its enum type', () => {
    expect(downSql).toContain('drop table if exists "refund_requests"');
    expect(downSql).toContain('DROP TYPE IF EXISTS refund_status');
  });
});
