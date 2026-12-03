import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Header from '../src/components/Header.jsx';
import { useAuth } from '../src/context/AuthContext.jsx';
import { wishlistApi } from '../src/api/endpoints.js';

// SCRUM-150: which links and icons the header shows for each role.
vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: vi.fn(() => ({ user: null })),
}));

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

beforeEach(() => {
  vi.spyOn(wishlistApi, 'list').mockResolvedValue({ products: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
  useAuth.mockReturnValue({ user: null });
});

describe('Header links per role', () => {
  it('shows a guest Home and Shop, with the cart icon', () => {
    renderHeader(null);
    expect(menuLinks()).toEqual(['Home', 'Shop']);
    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
  });

  it('shows a customer Orders, Wishlist and the cart, like before', async () => {
    renderHeader('CUSTOMER');
    expect(menuLinks()).toEqual(['Home', 'Shop', 'Orders', 'Wishlist']);
    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Wishlist' })).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    // Wait for the wishlist count request, so it does not finish after the test.
    await vi.waitFor(() => expect(wishlistApi.list).toHaveBeenCalled());
  });

  it.each([
    ['PRODUCT_MANAGER', '/admin/deliveries'],
    ['SALES_MANAGER', '/admin/pricing'],
  ])('shows %s Home, Shop and Admin, with no shopping links', (role, path) => {
    renderHeader(role);
    expect(menuLinks()).toEqual(['Home', 'Shop', 'Admin']);
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', path);
    expect(screen.queryByRole('link', { name: 'Cart' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Wishlist' })).not.toBeInTheDocument();
    expect(wishlistApi.list).not.toHaveBeenCalled();
  });

  it('shows the support agent Home, Shop and Support, with no shopping links', () => {
    renderHeader('SUPPORT_AGENT');
    expect(menuLinks()).toEqual(['Home', 'Shop', 'Support']);
    expect(screen.getByRole('link', { name: 'Support' })).toHaveAttribute('href', '/support');
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Cart' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Wishlist' })).not.toBeInTheDocument();
  });

  it('still shows staff the search and account buttons', () => {
    renderHeader('SALES_MANAGER');
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/profile');
  });

  it('highlights Support on /support, the same way as Admin', () => {
    renderHeader('SUPPORT_AGENT', '/support');
    expect(screen.getByRole('link', { name: 'Support' })).toHaveClass('site-nav-link', 'active');
  });

  it('does not highlight Support on other pages', () => {
    renderHeader('SUPPORT_AGENT', '/shop');
    expect(screen.getByRole('link', { name: 'Support' })).not.toHaveClass('active');
  });
});
