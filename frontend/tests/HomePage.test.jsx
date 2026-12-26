import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import HomePage from '../src/pages/HomePage.jsx';
import { categoriesApi } from '../src/api/endpoints.js';
import { SECTIONS, categoriesIn, sectionPath } from '../src/utils/sections.js';

vi.mock('../src/api/endpoints.js', () => import('./fixtures/fakeCatalog.js'));

function renderHome() {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <HomePage />
    </MemoryRouter>
  );
}

describe('HomePage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the hero with its two actions', () => {
    renderHome();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Make the coffee you'd queue for.");
    expect(screen.getByRole('link', { name: 'Shop machines' })).toHaveAttribute('href', sectionPath('machines'));
    expect(screen.getByRole('link', { name: 'Shop coffee' })).toHaveAttribute('href', sectionPath('coffee'));
  });

  it('links the five sections with their real product counts', async () => {
    renderHome();
    const heading = screen.getByRole('heading', { level: 2, name: 'Shop by section' });
    const section = within(heading.closest('section'));
    await section.findByText('26 products');
    const cards = section.getAllByRole('link').map((card) => [card.textContent, card.getAttribute('href')]);
    const { categories } = await categoriesApi.list();
    const count = (key) => categoriesIn(key, categories).reduce((sum, category) => sum + category.productCount, 0);
    expect(cards).toEqual(
      SECTIONS.map(({ key, label }) => [`${label}${count(key)} products`, sectionPath(key)])
    );
    expect(SECTIONS.reduce((sum, { key }) => sum + count(key), 0)).toBe(51);
  });

  it('writes the singular for a section with one product', async () => {
    const { categories } = await categoriesApi.list();
    const oneGrinder = categories.map((category) =>
      category.slug === 'grinders' ? { ...category, productCount: 1 } : category
    );
    vi.spyOn(categoriesApi, 'list').mockResolvedValueOnce({ categories: oneGrinder });
    renderHome();
    expect(await screen.findByText('1 product')).toBeInTheDocument();
  });

  it('shows the four most popular products', async () => {
    renderHome();
    const heading = await screen.findByRole('heading', { level: 2, name: 'What people are buying' });
    const section = within(heading.closest('section'));
    const names = section.getAllByRole('article').map((card) => within(card).getByRole('heading').textContent);
    expect(names).toEqual([
      'Hola Sol Turkish Coffee 250 g',
      'Sage The Barista Express Impress',
      'Hola Sol Espresso Italiano Beans 250 g',
      'Bialetti Moka Express 1 Cup',
    ]);
  });

  it('tells the story in between, with links to About us and the coffee section', () => {
    renderHome();
    const link = (heading, name) =>
      within(screen.getByRole('region', { name: heading })).getByRole('link', { name }).getAttribute('href');
    expect(link('Café quality, at your counter.', 'About us')).toBe('/about');
    expect(link('How do you take it?', 'Find your coffee')).toBe(sectionPath('coffee'));
  });

  it('shows the error and tries again', async () => {
    const user = userEvent.setup();
    vi.spyOn(categoriesApi, 'list').mockRejectedValueOnce(new Error('Cannot reach the server.'));
    renderHome();
    expect(await screen.findByText('Cannot reach the server.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Grinders' })).toBeInTheDocument(); // the sections still work
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('26 products')).toBeInTheDocument();
  });
});
