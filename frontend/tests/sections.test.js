import { describe, it, expect } from 'vitest';
import {
  SECTIONS,
  SECTION_KEYS,
  SECTION_OF_CATEGORY,
  categoriesIn,
  sectionLabel,
  sectionOf,
  sectionPath,
} from '../src/utils/sections.js';

// SCRUM-135: the five shop sections and the categories under each.
const SEED_CATEGORIES = [
  { slug: 'espresso-machines' },
  { slug: 'automatic-machines' },
  { slug: 'filter-machines' },
  { slug: 'turkish-coffee-machines' },
  { slug: 'french-press-moka' },
  { slug: 'professional-machines' },
  { slug: 'coffee' },
  { slug: 'grinders' },
  { slug: 'coffee-serving' },
  { slug: 'care-accessories' },
];

describe('sections', () => {
  it('has the five sections in menu order', () => {
    expect(SECTIONS.map((section) => section.label)).toEqual([
      'Coffee Machines',
      'Manual Brewers',
      'Grinders',
      'Coffee',
      'Accessories',
    ]);
    expect(new Set(SECTION_KEYS).size).toBe(5);
  });

  it('puts every seed category under a real section', () => {
    for (const category of SEED_CATEGORIES) {
      expect(SECTION_KEYS).toContain(SECTION_OF_CATEGORY[category.slug]);
    }
  });

  it('groups the ten seed categories like the prototype', () => {
    const slugs = (key) => categoriesIn(key, SEED_CATEGORIES).map((category) => category.slug);
    expect(slugs('machines')).toEqual([
      'espresso-machines',
      'automatic-machines',
      'filter-machines',
      'turkish-coffee-machines',
      'professional-machines',
    ]);
    expect(slugs('brewers')).toEqual(['french-press-moka']);
    expect(slugs('grinders')).toEqual(['grinders']);
    expect(slugs('coffee')).toEqual(['coffee']);
    expect(slugs('accessories')).toEqual(['coffee-serving', 'care-accessories']);
  });

  it('uses the section the API sends when there is one (SCRUM-154)', () => {
    expect(sectionOf({ slug: 'grinders', section: 'machines' })).toBe('machines');
    expect(sectionOf({ slug: 'grinders', section: 'not-a-section' })).toBe('grinders');
  });

  it('puts an unknown category under Accessories, so it is never lost', () => {
    expect(sectionOf({ slug: 'new-category' })).toBe('accessories');
    expect(sectionOf(undefined)).toBe('accessories');
  });

  it('gives a label and a link for each section', () => {
    expect(sectionLabel('brewers')).toBe('Manual Brewers');
    expect(sectionLabel('nothing')).toBeUndefined();
    expect(sectionPath('coffee')).toBe('/shop?section=coffee');
  });
});
