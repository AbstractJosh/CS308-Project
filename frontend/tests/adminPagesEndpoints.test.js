import { describe, it, expect, vi, beforeEach } from 'vitest';
import { adminProductsApi, adminCommentsApi } from '../src/api/endpoints.js';
import { api } from '../src/api/client.js';

// SCRUM-83 (Ulukan): the admin products, stock and comments pages call these. Only api() is
// mocked, so the tests check the real paths, methods and bodies against docs/API.md.
vi.mock('../src/api/client.js', async (importOriginal) => ({
  ...(await importOriginal()),
  api: vi.fn(() => Promise.resolve({})),
}));

beforeEach(() => vi.mocked(api).mockClear());

describe('adminProductsApi', () => {
  it('lists the products and reads the categories from the public list', async () => {
    await adminProductsApi.list();
    await adminProductsApi.categories();
    expect(api).toHaveBeenNthCalledWith(1, '/admin/products');
    expect(api).toHaveBeenNthCalledWith(2, '/categories', { auth: false });
  });

  it('creates with POST and edits with PATCH, sending the form body', async () => {
    const body = { name: 'Hario V60 Dripper 02', cost: null };
    await adminProductsApi.create(body);
    await adminProductsApi.update(7, body);
    expect(api).toHaveBeenNthCalledWith(1, '/admin/products', { method: 'POST', body });
    expect(api).toHaveBeenNthCalledWith(2, '/admin/products/7', { method: 'PATCH', body });
  });

  it('removes with DELETE and sets the stock number with PATCH .../stock', async () => {
    await adminProductsApi.remove(7);
    await adminProductsApi.setStock(7, 20);
    expect(api).toHaveBeenNthCalledWith(1, '/admin/products/7', { method: 'DELETE' });
    expect(api).toHaveBeenNthCalledWith(2, '/admin/products/7/stock', {
      method: 'PATCH',
      body: { quantityInStock: 20 },
    });
  });
});

describe('adminCommentsApi', () => {
  it('lists one status, or every comment without a status', async () => {
    await adminCommentsApi.list('PENDING');
    await adminCommentsApi.list(undefined);
    expect(api).toHaveBeenNthCalledWith(1, '/admin/comments?status=PENDING');
    expect(api).toHaveBeenNthCalledWith(2, '/admin/comments');
  });

  it('approves or rejects with PATCH /admin/comments/:id', async () => {
    await adminCommentsApi.decide(12, 'APPROVED');
    expect(api).toHaveBeenCalledWith('/admin/comments/12', { method: 'PATCH', body: { status: 'APPROVED' } });
  });
});
