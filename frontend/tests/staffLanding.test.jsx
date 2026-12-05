import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../src/App.jsx';
import { tokenStore } from '../src/api/client.js';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';

// SCRUM-150: staff land on their own page after login, and /support exists.
// Only fetch is fake, so the real AuthProvider, LoginPage, RoleRoute and routes run.
const fetchMock = vi.fn();
const reply = (status, body) => ({ ok: status < 400, status, json: () => Promise.resolve(body) });
const userWithRole = (role) => ({ id: 2, name: 'Demo User', email: 'demo@crema.com', role });

function CurrentAddress() {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{`${pathname}${search}`}</p>;
}

// role: the user the fake backend answers with, for /auth/me and /auth/login.
function renderAt(path, role) {
  fetchMock.mockImplementation((url) => {
    const address = String(url);
    if (role && address.endsWith('/auth/me')) return Promise.resolve(reply(200, { user: userWithRole(role) }));
    if (role && address.endsWith('/auth/login')) {
      return Promise.resolve(reply(200, { user: userWithRole(role), token: 'new-token' }));
    }
    // Empty lists for every other call, so pages like the home page can render.
    return Promise.resolve(reply(200, { products: [], categories: [] }));
  });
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

async function logIn() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), 'demo@crema.com');
  await user.type(screen.getByLabelText('Password'), 'Demo1234');
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('LoginPage redirect per role', () => {
  it.each([
    ['CUSTOMER', '/'],
    ['PRODUCT_MANAGER', '/admin/deliveries'],
    ['SALES_MANAGER', '/admin/pricing'],
    ['SUPPORT_AGENT', '/support'],
  ])('sends %s to %s when there is no ?redirect', async (role, path) => {
    renderAt('/login', role);
    await logIn();
    await vi.waitFor(() => expect(screen.getByTestId('address').textContent).toBe(path));
  });

  it('keeps ?redirect=/checkout for a customer', async () => {
    renderAt('/login?redirect=%2Fcheckout&reason=checkout', 'CUSTOMER');
    await logIn();
    await vi.waitFor(() => expect(screen.getByTestId('address').textContent).toBe('/checkout'));
  });

  it.each([
    ['PRODUCT_MANAGER', '/checkout', '/admin/deliveries'],
    ['SALES_MANAGER', '/cart', '/admin/pricing'],
    ['SUPPORT_AGENT', '/checkout', '/support'],
  ])('sends %s with ?redirect=%s to %s instead', async (role, redirect, path) => {
    renderAt(`/login?redirect=${encodeURIComponent(redirect)}`, role);
    await logIn();
    await vi.waitFor(() => expect(screen.getByTestId('address').textContent).toBe(path));
  });

  it('keeps a staff redirect the user may open', async () => {
    renderAt('/login?redirect=%2Fadmin%2Fproducts', 'PRODUCT_MANAGER');
    await logIn();
    await vi.waitFor(() => expect(screen.getByTestId('address').textContent).toBe('/admin/products'));
  });
});

describe('/support page', () => {
  it('shows the chat queue placeholder to the support agent', async () => {
    tokenStore.set('saved-token');
    renderAt('/support', 'SUPPORT_AGENT');
    expect(await screen.findByRole('heading', { name: 'Chat queue' })).toBeInTheDocument();
    expect(
      screen.getByText('The live chat with customers comes in Sprint 4 (SCRUM-123 to 126, 133).')
    ).toBeInTheDocument();
  });

  it('shows "No access" to a customer', async () => {
    tokenStore.set('saved-token');
    renderAt('/support', 'CUSTOMER');
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Chat queue' })).not.toBeInTheDocument();
  });

  it('sends a guest to login and back to /support afterwards', async () => {
    renderAt('/support');
    await vi.waitFor(() =>
      expect(screen.getByTestId('address').textContent).toBe('/login?redirect=%2Fsupport')
    );
  });
});
