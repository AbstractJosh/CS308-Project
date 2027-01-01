import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../src/App.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import { authApi, wishlistApi } from '../src/api/endpoints.js';
import { tokenStore } from '../src/api/client.js';

const customer = {
  id: 1,
  name: 'Demo Customer',
  email: 'customer@crema.com',
  taxId: '1234567890',
  homeAddress: 'Sabancı University, Orta Mahalle, Tuzla, İstanbul',
  role: 'CUSTOMER',
};

function CurrentAddress() {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{`${pathname}${search}`}</p>;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <App />
          <CurrentAddress />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

function logInAs(user) {
  tokenStore.set('saved-token');
  vi.spyOn(authApi, 'me').mockResolvedValue({ user });
}

beforeEach(() => {
  vi.spyOn(wishlistApi, 'list').mockResolvedValue({ products: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('ProfilePage', () => {
  it('sends a guest to login', () => {
    renderAt('/profile');
    expect(screen.getByTestId('address')).toHaveTextContent('/login?redirect=%2Fprofile');
  });

  it('shows the name, email and home address of the logged-in user', async () => {
    logInAs(customer);
    renderAt('/profile');
    expect(await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' })).toBeInTheDocument();
    expect(screen.getByText('Demo Customer')).toBeInTheDocument();
    expect(screen.getByText('customer@crema.com')).toBeInTheDocument();
    expect(screen.getByText('Sabancı University, Orta Mahalle, Tuzla, İstanbul')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your orders' })).toHaveAttribute('href', '/orders');
  });

  it('logs out, forgets the token and goes to the home page', async () => {
    const user = userEvent.setup();
    logInAs(customer);
    renderAt('/profile');
    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(/^\/$/));
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByText('You are logged out')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/login');
  });

  it('links a customer to the wishlist', async () => {
    logInAs(customer);
    renderAt('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Your wishlist' })).toHaveAttribute('href', '/wishlist');
  });

  it('does not show the wishlist to a product manager', async () => {
    logInAs({ ...customer, name: 'Demo Manager', role: 'PRODUCT_MANAGER' });
    renderAt('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' });
    expect(screen.queryByRole('link', { name: 'Your wishlist' })).not.toBeInTheDocument();
    expect(wishlistApi.list).not.toHaveBeenCalled();
  });
});

describe('ProfilePage customer ID and staff view', () => {
  it('shows a customer their customer ID and no Role row', async () => {
    logInAs(customer);
    renderAt('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' });
    expect(within(screen.getByText('Customer ID').closest('div')).getByText('1')).toBeInTheDocument();
    expect(within(screen.getByText('Tax ID').closest('div')).getByText('1234567890')).toBeInTheDocument();
    expect(screen.queryByText('Role')).not.toBeInTheDocument();
  });

  it('shows a product manager their role and no Customer ID row', async () => {
    logInAs({ ...customer, name: 'Demo Manager', role: 'PRODUCT_MANAGER' });
    renderAt('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' });
    expect(within(screen.getByText('Role').closest('div')).getByText('Product manager')).toBeInTheDocument();
    expect(screen.queryByText('Customer ID')).not.toBeInTheDocument();
  });

  it('shows the role name of a sales manager', async () => {
    logInAs({ ...customer, name: 'Demo Manager', role: 'SALES_MANAGER' });
    renderAt('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' });
    expect(within(screen.getByText('Role').closest('div')).getByText('Sales manager')).toBeInTheDocument();
  });

  it('shows the role name of a support agent', async () => {
    logInAs({ ...customer, name: 'Demo Agent', role: 'SUPPORT_AGENT' });
    renderAt('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' });
    expect(within(screen.getByText('Role').closest('div')).getByText('Support agent')).toBeInTheDocument();
  });

  it('shows staff no orders or wishlist link but still the log out button', async () => {
    logInAs({ ...customer, name: 'Demo Manager', role: 'PRODUCT_MANAGER' });
    renderAt('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' });
    expect(screen.queryByRole('link', { name: 'Your orders' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Your wishlist' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  it('still links a customer to their orders', async () => {
    logInAs(customer);
    renderAt('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Hello, Demo' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Your orders' })).toHaveAttribute('href', '/orders');
  });
});
