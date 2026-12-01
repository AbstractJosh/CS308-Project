// Sprint 3 (Luis): checks the SQL that migration 006_reviews generates.
// knex can build the SQL text without connecting, so no database is needed.
import { describe, it, expect, afterAll } from 'vitest';
import knex from 'knex';
import { up, down } from '../../db/migrations/20261129_006_reviews.js';

const db = knex({ client: 'pg' });
afterAll(() => db.destroy());
const upSql = up(db).toString();
const downSql = down(db).toString();

describe('migration 20261129_006_reviews', () => {
  it('only creates the reviews table, with the columns of handbook 6.3', () => {
    const created = [...upSql.matchAll(/create table "(\w+)"/g)].map((m) => m[1]);
    expect(created).toEqual(['reviews']);
    expect(upSql).toContain('"product_id" integer not null');
    expect(upSql).toContain('"user_id" integer not null');
    expect(upSql).toContain('"order_item_id" integer not null');
    expect(upSql).toContain('"rating" integer not null');
    expect(upSql).toContain('"comment" varchar(1000) null');
    expect(upSql).toContain('"comment_status" "review_comment_status" null');
  });

  it('keeps comment_status to PENDING, APPROVED or REJECTED with a native enum', () => {
    expect(upSql).toContain(`create type "review_comment_status" as enum ('PENDING', 'APPROVED', 'REJECTED')`);
  });

  it('lets the database refuse a rating outside 1 to 5 and a comment without a status', () => {
    expect(upSql).toContain('check (rating between 1 and 5)');
    expect(upSql).toContain('check ((comment is null) = (comment_status is null))');
  });

  it('keeps one review per customer and product (handbook 6.3)', () => {
    expect(upSql).toContain('unique ("user_id", "product_id")');
  });

  it('drops reviews with their user, but never lets a product or order item vanish under them', () => {
    expect(upSql).toContain('foreign key ("user_id") references "users" ("id") on delete CASCADE');
    expect(upSql).toMatch(/foreign key \("product_id"\) references "products" \("id"\)(?! on delete)/);
    expect(upSql).toMatch(/foreign key \("order_item_id"\) references "order_items" \("id"\)(?! on delete)/);
  });

  it('down drops only the reviews table and its enum type', () => {
    expect(downSql).toContain('drop table if exists "reviews"');
    expect(downSql).toContain('DROP TYPE IF EXISTS review_comment_status');
  });
});
