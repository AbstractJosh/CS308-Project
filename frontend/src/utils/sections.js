// The five sections of the shop menu and the categories under each (SCRUM-135). Owner: Neslihan.
// The header, the footer and the section pages (Sidar, SCRUM-158) all read this list.
// Murat's SCRUM-154 stores the section of every category in the database too; until then,
// and for categories the product manager adds later, SECTION_OF_CATEGORY is the fallback.

export const SECTIONS = [
  { key: 'machines', label: 'Coffee Machines' },
  { key: 'brewers', label: 'Manual Brewers' },
  { key: 'grinders', label: 'Grinders' },
  { key: 'coffee', label: 'Coffee' },
  { key: 'accessories', label: 'Accessories' },
];

export const SECTION_KEYS = SECTIONS.map((section) => section.key);

// Category slug (seed data) -> section key.
export const SECTION_OF_CATEGORY = {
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

// The section of a category: from the API when it sends one (SCRUM-154), otherwise from the list.
// An unknown category falls under Accessories, so it is never lost from the menu.
export function sectionOf(category) {
  if (!category) return 'accessories';
  if (SECTION_KEYS.includes(category.section)) return category.section;
  return SECTION_OF_CATEGORY[category.slug] || 'accessories';
}

// The categories of one section, in the order they came.
export function categoriesIn(sectionKey, categories) {
  return categories.filter((category) => sectionOf(category) === sectionKey);
}

export function sectionLabel(sectionKey) {
  return SECTIONS.find((section) => section.key === sectionKey)?.label;
}

// Where a section link goes. Until Sidar's section pages (SCRUM-158) exist, this opens the
// normal shop page, so no link is broken; SCRUM-158 changes it to `/shop/${sectionKey}`.
export function sectionPath(sectionKey) {
  return `/shop?section=${sectionKey}`;
}
