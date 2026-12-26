// SCRUM-13 (Luis): small pure helpers for the catalog queries (handbook 5.3, 7.1, 8.1).
// Nothing here runs a query, so every function can be unit tested without a database.
// Sprint 2: Sidar adds search (q) and sort to applyProductFilters.

// Columns every product query selects. Products are read as "p" and joined with
// their category as "c". cost and is_active are never selected (handbook 8.1).
export const PRODUCT_COLUMNS = [
  'p.id',
  'p.name',
  'p.model',
  'p.serial_number',
  'p.description',
  'p.quantity_in_stock',
  'p.price',
  'p.list_price', // SCRUM-119: the price without the discount
  'p.discount_percent',
  'p.warranty_status',
  'p.distributor',
  'p.image_count',
  'p.popularity',
  'p.category_id',
  'p.created_at',
  'p.updated_at',
  'c.name as category_name',
  'c.slug as category_slug',
];

// Ratings (req 5, handbook 7.7): every rating counts at once, approved comment or not.
// Two subquery columns for any query on "products as p"; pass the knex instance (db) so this
// file still runs no query itself. averageRating is rounded to 1 decimal, 0 with no ratings.
// Add them next to PRODUCT_COLUMNS: .select([...PRODUCT_COLUMNS, ...ratingColumns(db)])
export function ratingColumns(knex) {
  return [
    knex.raw('(select coalesce(round(avg(r.rating), 1), 0) from reviews r where r.product_id = p.id) as average_rating'),
    knex.raw('(select count(*) from reviews r where r.product_id = p.id)::int as rating_count'),
  ];
}

// Adds the list filters to a knex query on "products as p" joined with "categories as c".
// filters = req.validatedQuery, for example { category: 'coffee' }.
export function applyProductFilters(query, filters = {}) {
  query.where('p.is_active', true);
  if (filters.category) query.where('c.slug', filters.category);
  if (filters.q) {
    // SCRUM-114: Turkish letters are folded on both sides, so "fabrikasi" and "FABRİKASI"
    // find "Kahve Fabrikası" (ILIKE alone lowercases with English rules: I -> i, never ı).
    const pattern = `%${escapeLike(foldTurkish(filters.q))}%`;
    query.where((search) =>
      search
        .whereRaw('translate(??, ?, ?) ilike ?', ['p.name', TURKISH_LETTERS, PLAIN_LETTERS, pattern])
        .orWhereRaw('translate(??, ?, ?) ilike ?', ['p.description', TURKISH_LETTERS, PLAIN_LETTERS, pattern]),
    );
  }
  const sortOrder = SORT_ORDERS[filters.sort];
  if (sortOrder) query.orderBy(sortOrder.column, sortOrder.direction);
  // Default order is by id (handbook 7.1).
  query.orderBy('p.id', 'asc');
  return query;
}

export const SORT_ORDERS = {
  price_asc: { column: 'p.price', direction: 'asc' },
  price_desc: { column: 'p.price', direction: 'desc' },
  popularity: { column: 'p.popularity', direction: 'desc' },
  newest: { column: 'p.created_at', direction: 'desc' },
};

// SCRUM-114: each Turkish letter and the plain letter it is folded to, at the same position.
// The database does the same with translate(), so both sides of the search match.
export const TURKISH_LETTERS = 'ıİşŞğĞçÇöÖüÜ';
export const PLAIN_LETTERS = 'iisSgGcCoOuU';

// "FABRİKASI" -> "FABRiKASI", "Fabrikası" -> "Fabrikasi". Upper and lower case are left to ILIKE.
export function foldTurkish(text) {
  return [...text].map((char) => {
    const index = TURKISH_LETTERS.indexOf(char);
    return index === -1 ? char : PLAIN_LETTERS[index];
  }).join('');
}

export function escapeLike(term) {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// Turns one database row (keys already camelCase from db/knex.js) into the
// Product JSON object of handbook 8.1.
export function toProduct(row) {
  const quantityInStock = Number(row.quantityInStock);
  return {
    id: row.id,
    name: row.name,
    model: row.model,
    serialNumber: row.serialNumber,
    description: row.description,
    quantityInStock,
    price: Number(row.price), // pg returns DECIMAL as a string
    // SCRUM-119: price is what the customer pays; listPrice is the price without the discount.
    listPrice: Number(row.listPrice ?? row.price),
    discountPercent: Number(row.discountPercent ?? 0),
    warrantyStatus: row.warrantyStatus,
    distributor: row.distributor,
    imageCount: row.imageCount,
    popularity: row.popularity,
    categoryId: row.categoryId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    inStock: quantityInStock > 0,
    // From ratingColumns(); pg returns ROUND() as a string.
    averageRating: Number(row.averageRating ?? 0),
    ratingCount: Number(row.ratingCount ?? 0),
    category: { id: row.categoryId, name: row.categoryName, slug: row.categorySlug },
  };
}

// Turns one categories row with its product count into the Category JSON object.
export function toCategory(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    section: row.section, // SCRUM-154: one of the five shop menu sections
    description: row.description ?? null,
    productCount: Number(row.productCount), // COUNT() comes back as a string in pg
  };
}
