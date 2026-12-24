import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import Header from '../src/components/Header.jsx';
import Footer from '../src/components/Footer.jsx';
import { OPEN_CHAT_EVENT } from '../src/components/SupportChat.jsx';
import { useAuth } from '../src/context/AuthContext.jsx';
import { wishlistApi } from '../src/api/endpoints.js';
import { announceWishlist } from '../src/utils/wishlistEvents.js';

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: vi.fn(() => ({ user: null })),
}));

function CurrentLocation() {
  const { pathname, search } = useLocation();
  return <output aria-label="location">{`${pathname}${search}`}</output>;
}

function renderLayout() {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Header />
      <Footer />
      <CurrentLocation />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.spyOn(wishlistApi, 'list').mockResolvedValue({ products: [] });
});

afterEach(() => vi.restoreAllMocks());

describe('Header', () => {
  afterEach(() => useAuth.mockReturnValue({ user: null }));

  // SCRUM-135: the menu per role is tested in staffHeader.test.jsx.
  it('links to the main pages', () => {
    renderLayout();
    const header = within(screen.getByRole('banner'));
    expect(header.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(header.getByRole('link', { name: 'Coffee Machines' })).toHaveAttribute('href', '/shop?section=machines');
    expect(header.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/login');
    expect(header.getByRole('link', { name: 'Cart' })).toHaveAttribute('href', '/cart');
  });

  it('keeps Orders out of the top bar; customers find it in the footer and their profile', () => {
    useAuth.mockReturnValue({ user: { role: 'CUSTOMER' } });
    renderLayout();
    const header = within(screen.getByRole('banner'));
    expect(header.queryByRole('link', { name: 'Orders' })).not.toBeInTheDocument();
    expect(header.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/profile');
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'href',
      '/orders'
    );
  });

  it('opens the search bar and submits to the shop page', async () => {
    const user = userEvent.setup();
    renderLayout();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.type(screen.getByRole('searchbox'), 'moka pot{Enter}');
    expect(screen.getByLabelText('location')).toHaveTextContent('/shop?q=moka%20pot');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('goes to the shop without a query when the search is empty', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.type(screen.getByRole('searchbox'), '   {Enter}');
    expect(screen.getByLabelText('location').textContent).toBe('/shop');
  });

  it('toggles the mobile menu', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Main' })).toHaveClass('site-nav-open');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await user.click(within(nav).getByRole('link', { name: 'Coffee' }));
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('navigation', { name: 'Main' })).not.toHaveClass('site-nav-open');
  });

  it('closes the mobile menu after a search', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.type(screen.getByRole('searchbox'), 'grinder{Enter}');
    expect(screen.getByRole('navigation', { name: 'Main' })).not.toHaveClass('site-nav-open');
  });
});

describe('Header wishlist link', () => {
  afterEach(() => useAuth.mockReturnValue({ user: null }));

  function wishlistIcon() {
    return screen.getAllByRole('link', { name: 'Wishlist' }).find((link) => link.matches('.site-icon-button'));
  }

  it('shows a customer the heart link with the number of saved products', async () => {
    useAuth.mockReturnValue({ user: { role: 'CUSTOMER' } });
    wishlistApi.list.mockResolvedValue({ products: [{ id: 1 }, { id: 2 }, { id: 3 }] });
    renderLayout();
    expect(wishlistIcon()).toHaveAttribute('href', '/wishlist');
    expect(await screen.findByTestId('wishlist-count')).toHaveTextContent('3');
  });

  it('shows no number when the wishlist is empty', async () => {
    useAuth.mockReturnValue({ user: { role: 'CUSTOMER' } });
    renderLayout();
    await waitFor(() => expect(wishlistApi.list).toHaveBeenCalledTimes(1));
    expect(wishlistIcon()).toBeInTheDocument();
    expect(screen.queryByTestId('wishlist-count')).not.toBeInTheDocument();
  });

  it('shows 99+ above 99 saved products', async () => {
    useAuth.mockReturnValue({ user: { role: 'CUSTOMER' } });
    const products = Array.from({ length: 100 }, (_, index) => ({ id: index + 1 }));
    wishlistApi.list.mockResolvedValue({ products });
    renderLayout();
    expect(await screen.findByTestId('wishlist-count')).toHaveTextContent('99+');
  });

  it.each([
    ['a guest', null],
    ['a product manager', { role: 'PRODUCT_MANAGER' }],
  ])('hides the wishlist from %s', (_, user) => {
    useAuth.mockReturnValue({ user });
    renderLayout();
    expect(screen.queryByRole('link', { name: 'Wishlist' })).not.toBeInTheDocument();
    expect(wishlistApi.list).not.toHaveBeenCalled();
  });

  it('shows no number when the wishlist cannot be loaded', async () => {
    useAuth.mockReturnValue({ user: { role: 'CUSTOMER' } });
    wishlistApi.list.mockRejectedValue(new Error('Network error'));
    renderLayout();
    await waitFor(() => expect(wishlistApi.list).toHaveBeenCalledTimes(1));
    expect(wishlistIcon()).toBeInTheDocument();
    expect(screen.queryByTestId('wishlist-count')).not.toBeInTheDocument();
  });

  it('loads the number again after moving to another page', async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue({ user: { role: 'CUSTOMER' } });
    wishlistApi.list.mockResolvedValueOnce({ products: [{ id: 1 }] }).mockResolvedValueOnce({
      products: [{ id: 1 }, { id: 2 }],
    });
    renderLayout();
    expect(await screen.findByTestId('wishlist-count')).toHaveTextContent('1');
    await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Coffee' }));
    await waitFor(() => expect(screen.getByTestId('wishlist-count')).toHaveTextContent('2'));
    expect(wishlistApi.list).toHaveBeenCalledTimes(2);
  });

  it('changes the number at once when the wishlist changes on the same page', async () => {
    useAuth.mockReturnValue({ user: { role: 'CUSTOMER' } });
    wishlistApi.list.mockResolvedValue({ products: [{ id: 1 }] });
    renderLayout();
    expect(await screen.findByTestId('wishlist-count')).toHaveTextContent('1');
    act(() => announceWishlist([{ id: 1 }, { id: 2 }]));
    expect(screen.getByTestId('wishlist-count')).toHaveTextContent('2');
    act(() => announceWishlist([]));
    expect(screen.queryByTestId('wishlist-count')).not.toBeInTheDocument();
    expect(wishlistApi.list).toHaveBeenCalledTimes(1);
  });
});

describe('Footer', () => {
  afterEach(() => useAuth.mockReturnValue({ user: null }));

  function columnLinks(name) {
    const column = within(screen.getByRole('contentinfo')).getByRole('navigation', { name });
    return within(column)
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);
  }

  it('shows the course and team line', () => {
    renderLayout();
    expect(screen.getByText('CS308 Software Engineering · Team 10 · Sabancı University')).toBeInTheDocument();
  });

  it('shows a guest the five sections, the account links and help', () => {
    renderLayout();
    expect(columnLinks('Shop').map(([text]) => text)).toEqual([
      'Coffee Machines',
      'Manual Brewers',
      'Grinders',
      'Coffee',
      'Accessories',
    ]);
    expect(columnLinks('Your account')).toEqual([
      ['Log in', '/login'],
      ['Create an account', '/register'],
      ['Cart', '/cart'],
    ]);
    expect(columnLinks('Help').map(([, href]) => href)).toEqual(['/help', '/help/returns', '/help/payment']);
    expect(columnLinks('Crema & Co.')).toEqual([
      ['About us', '/about'],
      ['hello@crema.example', 'mailto:hello@crema.example'],
    ]);
    const base = within(screen.getByRole('contentinfo'));
    expect(base.getByRole('link', { name: 'Terms of sale' })).toHaveAttribute('href', '/terms');
    expect(base.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
  });

  it('opens the support chat from the Help column', () => {
    renderLayout();
    const opened = vi.fn();
    window.addEventListener(OPEN_CHAT_EVENT, opened);
    fireEvent.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Chat with support' }));
    window.removeEventListener(OPEN_CHAT_EVENT, opened);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("shows a customer their orders, wishlist and profile", async () => {
    useAuth.mockReturnValue({ user: { role: 'CUSTOMER' } });
    renderLayout();
    expect(columnLinks('Your account')).toEqual([
      ['Orders', '/orders'],
      ['Wishlist', '/wishlist'],
      ['Profile', '/profile'],
    ]);
    await waitFor(() => expect(wishlistApi.list).toHaveBeenCalled());
  });

  it.each(['PRODUCT_MANAGER', 'SALES_MANAGER', 'SUPPORT_AGENT'])('is hidden for %s', (role) => {
    useAuth.mockReturnValue({ user: { role } });
    renderLayout();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  });
});
