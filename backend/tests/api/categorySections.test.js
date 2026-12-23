import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { signToken } from '../../src/utils/jwt.js';
import { notFound } from '../../src/utils/httpError.js';
import * as adminCatalogService from '../../src/services/adminCatalog.service.js';
import * as categoriesService from '../../src/services/categories.service.js';

// SCRUM-154 (Murat): every category has one of the five shop menu sections.
// The services are mocked, so no database is needed.
vi.mock('../../src/services/adminCatalog.service.js', () => ({
  createCategory: vi.fn(),
  updateCategorySection: vi.fn(),
}));
vi.mock('../../src/services/categories.service.js', () => ({ listCategories: vi.fn(), findCategory: vi.fn() }));

const bearer = (role) => ({ Authorization: `Bearer ${signToken({ id: 2, role })}` });
const PM = bearer('PRODUCT_MANAGER');
const SECTIONS = ['machines', 'brewers', 'grinders', 'coffee', 'accessories'];

beforeEach(() => vi.resetAllMocks());

describe('GET /api/categories shows the section', () => {
  it('sends the section of every category', async () => {
    const categories = [
      { id: 1, name: 'Espresso Machines', slug: 'espresso-machines', section: 'machines', description: null, productCount: 8 },
      { id: 5, name: 'French Press & Moka Pot', slug: 'french-press-moka', section: 'brewers', description: null, productCount: 4 },
    ];
    categoriesService.listCategories.mockResolvedValue(categories);
    const res = await request(app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(res.body.categories.map((c) => c.section)).toEqual(['machines', 'brewers']);
  });
});

describe('POST /api/admin/categories with a section', () => {
  it.each(SECTIONS)('accepts section %s', async (section) => {
    adminCatalogService.createCategory.mockResolvedValue({ id: 11, name: 'New', slug: 'new', section, description: null, productCount: 0 });
    const res = await request(app).post('/api/admin/categories').set(PM).send({ name: 'New', section });
    expect(res.status).toBe(201);
    expect(res.body.category.section).toBe(section);
    expect(adminCatalogService.createCategory).toHaveBeenCalledWith(expect.objectContaining({ section }));
  });

  it('answers 400 when the section is missing', async () => {
    const res = await request(app).post('/api/admin/categories').set(PM).send({ name: 'New' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Choose a section');
    expect(adminCatalogService.createCategory).not.toHaveBeenCalled();
  });

  it.each(['kitchen', 'Machines', '', 3])('answers 400 for the wrong section %s', async (section) => {
    const res = await request(app).post('/api/admin/categories').set(PM).send({ name: 'New', section });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Section must be one of: machines, brewers, grinders, coffee, accessories');
    expect(adminCatalogService.createCategory).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/admin/categories/:id', () => {
  it('moves the category and answers 200 { category }', async () => {
    const category = { id: 9, name: 'Coffee Serving', slug: 'coffee-serving', section: 'brewers', description: null, productCount: 6 };
    adminCatalogService.updateCategorySection.mockResolvedValue(category);
    const res = await request(app).patch('/api/admin/categories/9').set(PM).send({ section: 'brewers' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ category });
    expect(adminCatalogService.updateCategorySection).toHaveBeenCalledWith(9, 'brewers');
  });

  it('answers 400 for a wrong section', async () => {
    const res = await request(app).patch('/api/admin/categories/9').set(PM).send({ section: 'kitchen' });
    expect(res.status).toBe(400);
    expect(adminCatalogService.updateCategorySection).not.toHaveBeenCalled();
  });

  it('answers 400 for an empty body and for a bad id', async () => {
    expect((await request(app).patch('/api/admin/categories/9').set(PM).send({})).status).toBe(400);
    expect((await request(app).patch('/api/admin/categories/abc').set(PM).send({ section: 'coffee' })).status).toBe(400);
    expect(adminCatalogService.updateCategorySection).not.toHaveBeenCalled();
  });

  it('answers 404 for a category that does not exist', async () => {
    adminCatalogService.updateCategorySection.mockRejectedValue(notFound('Category not found'));
    const res = await request(app).patch('/api/admin/categories/999').set(PM).send({ section: 'coffee' });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Category not found' });
  });

  it.each(['CUSTOMER', 'SALES_MANAGER', 'SUPPORT_AGENT'])('answers 403 to %s (product manager only)', async (role) => {
    const res = await request(app).patch('/api/admin/categories/9').set(bearer(role)).send({ section: 'coffee' });
    expect(res.status).toBe(403);
    expect(adminCatalogService.updateCategorySection).not.toHaveBeenCalled();
  });

  it('answers 401 without a login', async () => {
    const res = await request(app).patch('/api/admin/categories/9').send({ section: 'coffee' });
    expect(res.status).toBe(401);
  });
});
