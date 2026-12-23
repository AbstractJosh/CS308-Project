// SCRUM-13 (Luis): the category list with how many active products each has (handbook 8.1, 8.2).
import db from '../db/knex.js';
import { toCategory } from '../utils/productQuery.js';

// Categories with their active product count.
// LEFT JOIN so a category with no active products still appears, with productCount 0.
function categoriesWithCount() {
  return db('categories as c')
    .leftJoin('products as p', function joinActiveProducts() {
      this.on('p.category_id', '=', 'c.id').andOn('p.is_active', '=', db.raw('true'));
    })
    .select('c.id', 'c.name', 'c.slug', 'c.section', 'c.description') // section: SCRUM-154
    .count('p.id as product_count')
    .groupBy('c.id');
}

// GET /categories, in id order (the order of handbook Appendix A).
export async function listCategories() {
  const rows = await categoriesWithCount().orderBy('c.id', 'asc');
  return rows.map(toCategory);
}

// One category in the same shape, or null (SCRUM-154: the answer of PATCH /admin/categories/:id).
export async function findCategory(id) {
  const row = await categoriesWithCount().where('c.id', id).first();
  return row ? toCategory(row) : null;
}
