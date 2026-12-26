// SCRUM-122 (Murat): checks the SQL that migration 011_product_discounts generates. No database is needed.
import { describe, it, expect } from 'vitest';
import knex from 'knex';
import { up, down } from '../../db/migrations/20261225_011_product_discounts.js';

const db = knex({ client: 'pg' });
const upSql = up(db).toString();
const downSql = down(db).toString();

describe('migration 20261225_011_product_discounts', () => {
  it('fills the list price of existing products before it is NOT NULL', () => {
    const fill = upSql.indexOf('update "products" set "list_price" = "price"');
    expect(fill).toBeGreaterThan(upSql.indexOf('add column "list_price" decimal(10, 2)'));
    expect(upSql.indexOf('alter column "list_price" set not null')).toBeGreaterThan(fill);
  });

  it('starts without a discount and only allows 0 to 99', () => {
    expect(upSql).toContain('"discount_percent" integer not null default \'0\'');
    expect(upSql).toContain('discount_percent between 0 and 99');
  });

  it('down puts the list price back before the columns are dropped', () => {
    const restore = downSql.indexOf('update "products" set "price" = "list_price"');
    expect(restore).toBeGreaterThan(-1);
    expect(downSql.indexOf('drop column "list_price"')).toBeGreaterThan(restore);
  });
});
