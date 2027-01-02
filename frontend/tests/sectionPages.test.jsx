import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import CatalogPage from '../src/pages/CatalogPage.jsx';
import { categoriesApi, productsApi } from '../src/api/endpoints.js';
import { sectionPath } from '../src/utils/sections.js';

vi.mock('../src/api/endpoints.js', () => import('./fixtures/fakeCatalog.js'));

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{`${pathname}${search}`}</output>;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/shop" element={<CatalogPage />} />
        <Route path="/shop/:category" element={<CatalogPage />} />
      </Routes>
      <Address />
    </MemoryRouter>
  );
}

const address = () => screen.getByTestId('address').textContent;
const chips = () => within(screen.getByRole('navigation', { name: 'Categories' }));
const chipNames = () => chips().getAllByRole('link').map((link) => link.textContent);

describe('Section pages', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['machines', 'Coffee Machines', '26 products'],
    ['brewers', 'Manual Brewers', '4 products'],
    ['grinders', 'Grinders', '4 products'],
    ['coffee', 'Coffee', '6 products'],
    ['accessories', 'Accessories', '11 products'],
  ])('shows every product of /shop/%s', async (key, title, count) => {
    renderAt(sectionPath(key));
    expect(await screen.findByText(count)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(address()).toBe(`/shop/${key}`);
  });

  it('has filter chips only for the categories of the section', async () => {
    renderAt('/shop/machines');
    await screen.findByText('26 products');
    expect(chipNames()).toEqual([
      'All',
      'Espresso Machines',
      'Fully Automatic Machines',
      'Filter Coffee Machines',
      'Turkish Coffee Machines',
      'Professional Machines',
    ]);
    expect(chips().getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'page');
  });

  it('has no filter chips when the section has a single category', async () => {
    renderAt('/shop/coffee');
    await screen.findByText('6 products');
    expect(screen.queryByRole('navigation', { name: 'Categories' })).not.toBeInTheDocument();
  });

  it('filters by a category and goes back to the whole section with All', async () => {
    const user = userEvent.setup();
    renderAt('/shop/machines');
    await screen.findByText('26 products');
    await user.click(chips().getByRole('link', { name: 'Espresso Machines' }));
    expect(await screen.findByText('8 products')).toBeInTheDocument();
    expect(address()).toBe('/shop/machines?category=espresso-machines');
    expect(chips().getByRole('link', { name: 'Espresso Machines' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 1, name: 'Coffee Machines' })).toBeInTheDocument();
    await user.click(chips().getByRole('link', { name: 'All' }));
    expect(await screen.findByText('26 products')).toBeInTheDocument();
    expect(address()).toBe('/shop/machines');
  });

  it('opens an old category link in its section with the category picked', async () => {
    renderAt('/shop/filter-machines?sort=price_asc');
    expect(await screen.findByText('6 products')).toBeInTheDocument();
    expect(address()).toBe('/shop/machines?category=filter-machines&sort=price_asc');
    expect(chips().getByRole('link', { name: 'Filter Coffee Machines' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('price_asc');
  });

  it('does not ask for the products again after opening an old category link', async () => {
    const browse = vi.spyOn(productsApi, 'browse');
    renderAt('/shop/filter-machines');
    await screen.findByText('6 products');
    expect(address()).toBe('/shop/machines?category=filter-machines');
    expect(browse).toHaveBeenCalledTimes(1);
  });

  it('keeps the category and the section when the sort changes', async () => {
    const user = userEvent.setup();
    renderAt('/shop/machines?category=espresso-machines');
    await screen.findByText('8 products');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price_asc');
    expect(address()).toBe('/shop/machines?category=espresso-machines&sort=price_asc');
    await screen.findByText('8 products');
    expect(screen.getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Caso Gourmet Latte');
  });

  it('uses the section the API sends', async () => {
    const { categories } = await categoriesApi.list();
    vi.spyOn(categoriesApi, 'list').mockResolvedValue({
      categories: categories.map((item) => (item.slug === 'coffee-serving' ? { ...item, section: 'coffee' } : item)),
    });
    renderAt('/shop/coffee');
    expect(await screen.findByText('11 products')).toBeInTheDocument();
    expect(chipNames()).toEqual(['All', 'Coffee', 'Coffee Serving']);
    expect(chips().getByRole('link', { name: 'Coffee' })).toHaveAttribute('href', '/shop/coffee?category=coffee');
  });

  it('moves a category link to the section the category is in now', async () => {
    renderAt('/shop/machines?category=grinders');
    expect(await screen.findByText('4 products')).toBeInTheDocument();
    expect(address()).toBe('/shop/grinders?category=grinders');
  });

  it('shows a message for an unknown category in a section', async () => {
    renderAt('/shop/machines?category=tea');
    expect(await screen.findByText('Category not found')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('shows a message for a section with no products', async () => {
    vi.spyOn(productsApi, 'browse').mockResolvedValue({ products: [] });
    renderAt('/shop/brewers');
    expect(await screen.findByText('There are no products in this section.')).toBeInTheDocument();
  });
});
