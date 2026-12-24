import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Header from '../src/components/Header.jsx';
import { useAuth } from '../src/context/AuthContext.jsx';
import { wishlistApi } from '../src/api/endpoints.js';

// SCRUM-135 (before: SCRUM-150, SCRUM-70): which links the top bar shows for each role.
// Guests and customers get Home and the five sections; staff get their own work pages.
vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: vi.fn(() => ({ user: null })),
}));

const SECTION_LABELS = ['Coffee Machines', 'Manual Brewers', 'Grinders', 'Coffee', 'Accessories'];

function renderHeader(role, path = '/') {
  useAuth.mockReturnValue({ user: role ? { id: 2, name: 'Demo', role } : null });
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Header />
    </MemoryRouter>
  );
}

// The text of every link in the main menu, in order.
function menuLinks() {
  const nav = screen.getByRole('navigation', { name: 'Main' });
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

function menuLink(name) {
  return within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name });
}

beforeEach(() => {
  vi.spyOn(wishlistApi, 'list').mockResolvedValue({ products: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
  useAuth.mockReturnValue({ user: null });
});

describe('Top bar links per role', () => {
  it('shows a guest Home and the five sections, with the cart icon', () => {
    renderHeader(null);
    expect(menuLinks()).toEqual(['Home', ...SECTION_LABELS]);
    expect(menuLink('Coffee')).toHaveAttribute('href', '/shop?section=coffee');
    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
  });

  it('shows a customer the same menu, with the wishlist and cart icons', async () => {
    renderHeader('CUSTOMER');
    // The Wishlist link in the menu only shows on phones (CSS); wider screens use the heart icon.
    expect(menuLinks()).toEqual(['Home', ...SECTION_LABELS, 'Wishlist']);
    expect(menuLink('Wishlist')).toHaveClass('site-nav-wishlist');
    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
    const heart = screen.getAllByRole('link', { name: 'Wishlist' }).find((link) => link.classList.contains('site-icon-button'));
    expect(heart).toHaveAttribute('href', '/wishlist');
    // Wait for the wishlist count request, so it does not finish after the test.
    await vi.waitFor(() => expect(wishlistApi.list).toHaveBeenCalled());
  });

  it('shows the product manager their pages and no shopping links', () => {
    renderHeader('PRODUCT_MANAGER', '/admin/deliveries');
    expect(menuLinks()).toEqual(['Deliveries', 'Products', 'Stock', 'Comments', 'Categories', 'Invoices']);
    expect(menuLink('Products')).toHaveAttribute('href', '/admin/products');
    expect(screen.queryByRole('link', { name: 'Cart' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Wishlist' })).not.toBeInTheDocument();
    expect(wishlistApi.list).not.toHaveBeenCalled();
  });

  it('shows the sales manager their pages and no shopping links', () => {
    renderHeader('SALES_MANAGER', '/admin/pricing');
    expect(menuLinks()).toEqual(['Pricing', 'Invoices', 'Reports', 'Refunds']);
    expect(screen.queryByRole('link', { name: 'Cart' })).not.toBeInTheDocument();
  });

  it('shows the support agent the chat queue and no shopping links', () => {
    renderHeader('SUPPORT_AGENT', '/support');
    expect(menuLinks()).toEqual(['Chat queue']);
    expect(menuLink('Chat queue')).toHaveAttribute('href', '/support');
    expect(screen.queryByRole('link', { name: 'Cart' })).not.toBeInTheDocument();
  });

  it.each([
    ['PRODUCT_MANAGER', '/admin/deliveries'],
    ['SALES_MANAGER', '/admin/pricing'],
    ['SUPPORT_AGENT', '/support'],
  ])('sends the logo of %s to their first work page', (role, path) => {
    renderHeader(role);
    expect(screen.getByRole('link', { name: /CREMA & CO\./ })).toHaveAttribute('href', path);
  });

  it('still shows staff the search and account buttons', () => {
    renderHeader('SALES_MANAGER');
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/profile');
  });
});

describe('Top bar highlight', () => {
  it.each([
    ['/admin/products', 'PRODUCT_MANAGER', 'Products'],
    ['/admin/comments', 'PRODUCT_MANAGER', 'Comments'],
    ['/admin/reports', 'SALES_MANAGER', 'Reports'],
    ['/support', 'SUPPORT_AGENT', 'Chat queue'],
  ])('highlights only the open page on %s', (path, role, label) => {
    renderHeader(role, path);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const active = within(nav)
      .getAllByRole('link')
      .filter((link) => link.classList.contains('active'))
      .map((link) => link.textContent);
    expect(active).toEqual([label]);
  });

  it('highlights the open section and nothing else', () => {
    renderHeader(null, '/shop?section=grinders');
    expect(menuLink('Grinders')).toHaveClass('active');
    expect(menuLink('Grinders')).toHaveAttribute('aria-current', 'page');
    expect(menuLink('Coffee')).not.toHaveClass('active');
    expect(menuLink('Home')).not.toHaveClass('active');
  });

  it('also highlights a section on its own page (SCRUM-158)', () => {
    renderHeader(null, '/shop/coffee');
    expect(menuLink('Coffee')).toHaveClass('active');
  });

  it('highlights no section on the plain shop page', () => {
    renderHeader(null, '/shop');
    expect(screen.getByRole('navigation', { name: 'Main' }).querySelectorAll('.active')).toHaveLength(0);
  });
});
