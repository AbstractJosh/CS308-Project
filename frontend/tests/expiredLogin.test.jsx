import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { api, tokenStore } from '../src/api/client.js';
import { authApi } from '../src/api/endpoints.js';
import ProtectedRoute from '../src/components/ProtectedRoute.jsx';
import { AuthProvider, useAuth } from '../src/context/AuthContext.jsx';
import { CartProvider } from '../src/context/CartContext.jsx';
import { addGuestItem, loadGuestItems, saveGuestItems } from '../src/utils/cartStorage.js';

// SCRUM-166: a 401 on a request with a token logs out and opens
// /login?reason=expired&redirect=<the page>. Only fetch is fake.
const fetchMock = vi.fn();
const reply = (status, body) => ({ ok: status < 400, status, json: () => Promise.resolve(body) });
const refused = () => reply(401, { error: 'Please log in first' });
const customer = { id: 1, name: 'Demo Customer', role: 'CUSTOMER' };

let auth;
let place;
function Spy() {
  auth = useAuth();
  place = useLocation();
  return null;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <CartProvider>
          <Spy />
          <Routes>
            <Route path="/login" element={<p>login page</p>} />
            <Route path="/register" element={<p>register page</p>} />
            <Route path="/orders" element={<ProtectedRoute><p>orders page</p></ProtectedRoute>} />
            <Route path="*" element={<p>public page</p>} />
          </Routes>
        </CartProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

const loginParams = () => Object.fromEntries(new URLSearchParams(place.search));

// Logged in on a page, with the cart loaded.
async function openLoggedIn(path) {
  tokenStore.set('saved');
  fetchMock.mockImplementation((url) =>
    Promise.resolve(url === '/api/auth/me' ? reply(200, { user: customer }) : reply(200, { cart: { items: [], itemCount: 0, total: 0 } }))
  );
  renderAt(path);
  await screen.findByText(path.startsWith('/orders') ? 'orders page' : 'public page');
  await waitFor(() => expect(auth.user).toEqual(customer));
}

const callApi = (path, options) =>
  act(async () => {
    await api(path, options).catch(() => {});
  });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('expired login', () => {
  it('logs out and opens login with the reason and the page when a call answers 401', async () => {
    await openLoggedIn('/shop/coffee?sort=price');
    fetchMock.mockResolvedValue(refused());
    await callApi('/wishlist');

    expect(screen.getByText('login page')).toBeInTheDocument();
    expect(loginParams()).toEqual({ reason: 'expired', redirect: '/shop/coffee?sort=price' });
    expect(auth.user).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });

  it('keeps the reason on a page that needs login, where ProtectedRoute redirects too', async () => {
    await openLoggedIn('/orders');
    fetchMock.mockResolvedValue(refused());
    await callApi('/orders');
    expect(loginParams()).toEqual({ reason: 'expired', redirect: '/orders' });
  });

  it('does the same when the saved token is refused on load', async () => {
    tokenStore.set('saved');
    fetchMock.mockResolvedValue(refused());
    renderAt('/orders');
    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(loginParams()).toEqual({ reason: 'expired', redirect: '/orders' });
    expect(tokenStore.get()).toBeNull();
  });

  it.each(['/login?redirect=%2Fcheckout&reason=checkout', '/register'])(
    'stays on %s, so the redirect in the address is not lost',
    async (path) => {
      tokenStore.set('saved');
      fetchMock.mockResolvedValue(refused());
      renderAt(path);
      await waitFor(() => expect(tokenStore.get()).toBeNull());
      expect(`${place.pathname}${place.search}`).toBe(path);
    }
  );

  it('keeps the guest cart', async () => {
    const product = { id: 7, name: 'Espresso beans', price: 450, quantityInStock: 10, inStock: true };
    saveGuestItems(addGuestItem([], product, 2));
    const before = loadGuestItems();
    expect(before).toHaveLength(1);

    tokenStore.set('saved');
    fetchMock.mockResolvedValueOnce(reply(200, { user: customer })).mockResolvedValue(refused());
    renderAt('/shop'); // logged in, then the cart merge answers 401

    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(loadGuestItems()).toEqual(before);
  });

  it('gives the page a readable message instead of the raw API error', async () => {
    tokenStore.set('saved');
    fetchMock.mockResolvedValue(refused());
    await expect(api('/orders')).rejects.toMatchObject({
      status: 401,
      message: 'Your session ended. Please log in again.',
    });
  });

  it('does not treat a wrong password as an expired login', async () => {
    await openLoggedIn('/shop');
    fetchMock.mockResolvedValue(reply(401, { error: 'Email or password is incorrect' }));
    await act(async () => {
      await expect(authApi.login({ email: 'a@b.co', password: 'x' })).rejects.toThrow('Email or password is incorrect');
    });
    expect(screen.getByText('public page')).toBeInTheDocument();
    expect(tokenStore.get()).toBe('saved');
  });

  it('ignores a 401 about an old token after a new login', async () => {
    await openLoggedIn('/shop');
    let answer;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const oldCall = api('/wishlist').catch(() => {});
    fetchMock.mockResolvedValue(reply(200, { user: customer, token: 'new-token' }));
    await act(() => auth.login('customer@crema.com', 'Demo1234'));
    await act(async () => {
      answer(refused());
      await oldCall;
    });
    expect(tokenStore.get()).toBe('new-token');
    expect(auth.user).toEqual(customer);
    expect(screen.getByText('public page')).toBeInTheDocument();
  });

  it('logs out again when the next session expires too', async () => {
    await openLoggedIn('/shop');
    fetchMock.mockResolvedValue(refused());
    await callApi('/wishlist');
    expect(screen.getByText('login page')).toBeInTheDocument();

    fetchMock.mockResolvedValue(reply(200, { user: customer, token: 'second', cart: { items: [], itemCount: 0, total: 0 } }));
    await act(() => auth.login('customer@crema.com', 'Demo1234'));
    expect(auth.user).toEqual(customer);
    fetchMock.mockResolvedValue(refused());
    await callApi('/wishlist');
    expect(auth.user).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });
});
