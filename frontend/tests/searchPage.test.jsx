import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import SearchPage from '../src/pages/SearchPage.jsx';
import { productsApi } from '../src/api/endpoints.js';

vi.mock('../src/api/endpoints.js', () => import('./fixtures/fakeCatalog.js'));

function Address() {
  const location = useLocation();
  return <output data-testid="address">{`${location.pathname}${location.search}`}</output>;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/search" element={<SearchPage />} />
      </Routes>
      <Address />
    </MemoryRouter>
  );
}

describe('SearchPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends the trimmed term from the address to the API', async () => {
    const browse = vi.spyOn(productsApi, 'browse');
    renderAt('/search?q=%20oracle%20');
    expect(await screen.findByText('2 RESULTS')).toBeInTheDocument();
    expect(browse).toHaveBeenCalledWith({ q: 'oracle', sort: '' });
  });

  it('shows the title, the search term and a way to clear it', async () => {
    renderAt('/search?q=grinder');
    await screen.findByText(/RESULTS$/);
    expect(screen.getByRole('heading', { level: 1, name: 'Search results' })).toBeInTheDocument();
    expect(screen.getByText(/Results for “grinder”/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Clear search' })).toHaveAttribute('href', '/shop');
  });

  it('says RESULT for a single match', async () => {
    renderAt('/search?q=thermos');
    expect(await screen.findByText('1 RESULT')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('shows one card per result and keeps sold out products', async () => {
    renderAt('/search?q=oracle');
    await screen.findByText('2 RESULTS');
    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(2);
    const soldOut = cards.find((card) => within(card).queryByText('Sage The Oracle Dual Boiler'));
    expect(within(soldOut).getByRole('button')).toHaveTextContent('Sold out');
  });

  it('explains when nothing matches', async () => {
    renderAt('/search?q=teapot');
    expect(await screen.findByText('No matches')).toBeInTheDocument();
    expect(screen.getByText('Nothing matches “teapot”. Try another word.')).toBeInTheDocument();
    expect(screen.getByText('0 RESULTS')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Clear search' });
    expect(links).toHaveLength(2);
    links.forEach((link) => expect(link).toHaveAttribute('href', '/shop'));
  });

  it.each(['/search', '/search?q=%20'])('asks for a word when the address is %s', (path) => {
    const browse = vi.spyOn(productsApi, 'browse');
    renderAt(path);
    expect(screen.getByText('Search the shop')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to shop' })).toHaveAttribute('href', '/shop');
    expect(browse).not.toHaveBeenCalled();
    expect(screen.queryByRole('combobox', { name: 'Sort by' })).not.toBeInTheDocument();
    expect(screen.queryByText(/RESULTS?$/)).not.toBeInTheDocument();
  });

  it('keeps the term in the address when the sort changes', async () => {
    const user = userEvent.setup();
    const browse = vi.spyOn(productsApi, 'browse');
    renderAt('/search?q=moka');
    await screen.findByText('2 RESULTS');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price_desc');
    expect(screen.getByTestId('address').textContent).toBe('/search?q=moka&sort=price_desc');
    expect(browse).toHaveBeenLastCalledWith({ q: 'moka', sort: 'price_desc' });
    expect(await screen.findByRole('link', { name: 'Clear search' })).toHaveAttribute(
      'href',
      '/shop?sort=price_desc'
    );
  });

  it('ignores an unknown sort in the address', async () => {
    const browse = vi.spyOn(productsApi, 'browse');
    renderAt('/search?q=moka&sort=cheapest');
    await screen.findByText('2 RESULTS');
    expect(browse).toHaveBeenCalledWith({ q: 'moka', sort: '' });
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('');
  });

  it('shows the error and loads the results again on Try again', async () => {
    const user = userEvent.setup();
    vi.spyOn(productsApi, 'browse').mockRejectedValueOnce(new Error('Network down'));
    renderAt('/search?q=moka');
    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('Network down')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('2 RESULTS')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });
});
