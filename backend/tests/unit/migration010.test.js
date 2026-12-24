// SCRUM-156 (Luis): checks the SQL that migration 010_cart_lowered generates. No database is needed.
import { describe, it, expect } from 'vitest';
import knex from 'knex';
import { up, down } from '../../db/migrations/20261224_010_cart_lowered.js';

const db = knex({ client: 'pg' });
const upSql = up(db).toString();

describe('migration 20261224_010_cart_lowered', () => {
  it('creates only cart_lowered, with one row per cart and product', () => {
    expect(upSql.match(/create table "(\w+)"/g)).toEqual(['create table "cart_lowered"']);
    expect(upSql).toContain('primary key ("cart_id", "product_id")');
  });

  it('goes away with the cart, and only takes a real lowering', () => {
    expect(upSql).toMatch(/foreign key \("cart_id"\) references "carts" \("id"\) on delete CASCADE/i);
    expect(upSql).toContain('to_quantity >= 0 and from_quantity > to_quantity');
  });

  it('down drops the table', () => {
    expect(down(db).toString()).toBe('drop table if exists "cart_lowered"');
  });
});
