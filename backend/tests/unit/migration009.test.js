// SCRUM-154 (Murat): checks the SQL that migration 009_category_sections generates,
// and that the seed gives every category a section. No database is needed.
import { describe, it, expect } from 'vitest';
import knex from 'knex';
import { up, down, SECTIONS } from '../../db/migrations/20261218_009_category_sections.js';
import { categories } from '../../db/seeds/01_catalog_and_users.js';
import { CATEGORY_SECTIONS } from '../../src/utils/validators.js';
import { toCategory } from '../../src/utils/productQuery.js';

const db = knex({ client: 'pg' });
const upSql = up(db).toString();
const downSql = down(db).toString();

describe('migration 20261218_009_category_sections', () => {
  it('adds a section column that only takes the five menu sections', () => {
    expect(upSql).toContain(
      `create type "category_section" as enum ('machines', 'brewers', 'grinders', 'coffee', 'accessories')`,
    );
    expect(upSql).toContain('alter table "categories" add column "section" "category_section"');
  });

  it('fills the existing categories before making the column NOT NULL', () => {
    const fill = upSql.indexOf('update "categories" set "section"');
    const notNull = upSql.indexOf('alter column "section" set not null');
    expect(fill).toBeGreaterThan(-1);
    expect(notNull).toBeGreaterThan(fill);
    expect(upSql).toContain(`when 'french-press-moka' then 'brewers'`);
    expect(upSql).toContain(`else 'accessories' end`);
  });

  it('creates no table and touches no other table', () => {
    expect(upSql).not.toMatch(/create table/);
    const altered = [...upSql.matchAll(/alter table "(\w+)"/g)].map((m) => m[1]);
    expect(new Set(altered)).toEqual(new Set(['categories']));
  });

  it('down removes the column and the type', () => {
    expect(downSql).toContain('alter table "categories" drop column "section"');
    expect(downSql).toContain('drop type if exists "category_section"');
  });

  it('uses the same five sections as the validators', () => {
    expect(SECTIONS).toEqual(CATEGORY_SECTIONS);
  });
});

describe('seed: the section of every category', () => {
  it('gives each of the 10 categories the section from the card', () => {
    const sectionOf = Object.fromEntries(categories.map((c) => [c.slug, c.section]));
    expect(sectionOf).toEqual({
      'espresso-machines': 'machines',
      'automatic-machines': 'machines',
      'filter-machines': 'machines',
      'turkish-coffee-machines': 'machines',
      'professional-machines': 'machines',
      'french-press-moka': 'brewers',
      grinders: 'grinders',
      coffee: 'coffee',
      'care-accessories': 'accessories',
      'coffee-serving': 'accessories',
    });
  });

  it('only uses allowed sections, and every section has at least one category', () => {
    for (const category of categories) expect(CATEGORY_SECTIONS).toContain(category.section);
    expect(new Set(categories.map((c) => c.section))).toEqual(new Set(CATEGORY_SECTIONS));
  });
});

describe('toCategory', () => {
  it('passes the section through', () => {
    const category = toCategory({ id: 8, name: 'Grinders', slug: 'grinders', section: 'grinders', productCount: '5' });
    expect(category.section).toBe('grinders');
  });
});
