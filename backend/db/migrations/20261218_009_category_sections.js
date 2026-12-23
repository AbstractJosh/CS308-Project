// Sprint 4 (Murat, SCRUM-154): every category belongs to one of the five shop menu sections.
// The header and footer (Neslihan, SCRUM-135) group the categories by this column.
// Number 009 because the refunds migration (SCRUM-116) is 008.
// Never edit this file once it is on develop; add a new migration instead.

// Same list and order as frontend/src/utils/sections.js and CATEGORY_SECTIONS in validators.js.
export const SECTIONS = ['machines', 'brewers', 'grinders', 'coffee', 'accessories'];

// The categories that already exist on a laptop get their section here, so the column can be
// NOT NULL without running the seed again. A category added by the product manager that is
// not in this list goes under accessories, the same fallback the menu uses.
const SECTION_OF_SLUG = {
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
};

function fillExistingRows(knex) {
  const cases = Object.keys(SECTION_OF_SLUG).map(() => 'when ? then ?').join(' ');
  const bindings = Object.entries(SECTION_OF_SLUG).flat();
  return knex.raw(
    `update "categories" set "section" = (case "slug" ${cases} else 'accessories' end)::"category_section"`,
    bindings,
  );
}

export function up(knex) {
  return knex.schema
    // 1. The column, still allowed to be empty: existing rows have no section yet.
    .alterTable('categories', (table) => {
      // Native PostgreSQL enum, like user_role and order_status: no other value can be stored.
      table.enu('section', SECTIONS, { useNative: true, enumName: 'category_section' }).nullable();
    })
    // 2. A section for every existing category.
    .raw(fillExistingRows(knex).toString())
    // 3. From now on every category must have one.
    .alterTable('categories', (table) => {
      table.dropNullable('section');
    });
}

export function down(knex) {
  return knex.schema
    .alterTable('categories', (table) => {
      table.dropColumn('section');
    })
    .raw('drop type if exists "category_section"');
}
