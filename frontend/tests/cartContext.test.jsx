import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider, useAuth } from '../src/context/AuthContext.jsx';
import { CartProvider, useCart } from '../src/context/CartContext.jsx';
import { authApi, cartApi } from '../src/api/endpoints.js';
import { tokenStore } from '../src/api/client.js';
import { addGuestItem, buildCart, saveGuestItems } from '../src/utils/cartStorage.js';

// SCRUM-71: CartContext with the real AuthProvider. Only the API calls are mocked.
const grinder = { id: 40, name: 'Zassenhaus Manaos Hand Grinder', model: 'Manaos', serialNumber: 'CRM-GR-8004', price: 4199, imageCount: 4, quantityInStock: 5 };
const customer = { id: 1, name: 'Demo Customer', email: 'customer@crema.com', role: 'CUSTOMER' };
const serverCart = buildCart(addGuestItem([], grinder, 3));

// A small page that shows the cart and has buttons for every cart action.
function CartProbe() {
  const { cart, ready, addItem, updateQuantity, removeItem } = useCart();
  const { login, logout } = useAuth();
  return (
    <div>
      <p data-testid="state">{ready ? `${cart.itemCount} items, ${cart.subtotal}` : 'loading'}</p>
      <button onClick={() => addItem(grinder, 2)}>add</button>
      <button onClick={() => updateQuantity(40, 1)}>set one</button>
      <button onClick={() => removeItem(40)}>remove</button>
      <button onClick={() => login('customer@crema.com', 'Demo1234')}>login</button>
      <button onClick={logout}>logout</button>
    </div>
  );
}

function renderCart() {
  return render(
    <AuthProvider>
      <CartProvider>
        <CartProbe />
      </CartProvider>
    </AuthProvider>
  );
}

const state = () => screen.getByTestId('state');

afterEach(() => vi.restoreAllMocks());

describe('CartContext', () => {
  it('keeps a guest cart in localStorage', async () => {
    const user = userEvent.setup();
    renderCart();
    expect(state()).toHaveTextContent('0 items');
    await user.click(screen.getByRole('button', { name: 'add' }));
    expect(state()).toHaveTextContent('2 items, 8398');
    expect(JSON.parse(localStorage.getItem('crema_guest_cart'))[0].quantity).toBe(2);
    await user.click(screen.getByRole('button', { name: 'remove' }));
    expect(state()).toHaveTextContent('0 items');
  });

  it('loads the saved cart from the API for a logged-in user', async () => {
    tokenStore.set('saved-token');
    vi.spyOn(authApi, 'me').mockResolvedValueOnce({ user: customer });
    const get = vi.spyOn(cartApi, 'get').mockResolvedValueOnce({ cart: serverCart });
    renderCart();
    expect(await screen.findByText('3 items, 12597')).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('merges the guest cart once at login and then clears it (req 4)', async () => {
    saveGuestItems(addGuestItem([], grinder, 2));
    vi.spyOn(authApi, 'login').mockResolvedValueOnce({ user: customer, token: 'new-token' });
    const merge = vi.spyOn(cartApi, 'merge').mockResolvedValueOnce({ cart: serverCart });
    const user = userEvent.setup();
    renderCart();

    await user.click(screen.getByRole('button', { name: 'login' }));
    expect(await screen.findByText('3 items, 12597')).toBeInTheDocument();
    expect(merge).toHaveBeenCalledWith([{ productId: 40, quantity: 2 }]);
    expect(localStorage.getItem('crema_guest_cart')).toBeNull();
  });

  it('uses the API for changes when logged in, and shows an empty guest cart after logout', async () => {
    tokenStore.set('saved-token');
    vi.spyOn(authApi, 'me').mockResolvedValueOnce({ user: customer });
    vi.spyOn(cartApi, 'get').mockResolvedValueOnce({ cart: serverCart });
    const update = vi.spyOn(cartApi, 'updateItem').mockResolvedValueOnce({ cart: buildCart(addGuestItem([], grinder, 1)) });
    const user = userEvent.setup();
    renderCart();
    await screen.findByText('3 items, 12597');

    await user.click(screen.getByRole('button', { name: 'set one' }));
    await waitFor(() => expect(state()).toHaveTextContent('1 items, 4199'));
    expect(update).toHaveBeenCalledWith(40, 1);

    await user.click(screen.getByRole('button', { name: 'logout' }));
    expect(state()).toHaveTextContent('0 items');
  });

  it('keeps the guest items when the merge fails, so nothing is lost', async () => {
    saveGuestItems(addGuestItem([], grinder, 2));
    vi.spyOn(authApi, 'login').mockResolvedValueOnce({ user: customer, token: 'new-token' });
    vi.spyOn(cartApi, 'merge').mockRejectedValueOnce(new Error('Cannot reach the server. Is the backend running?'));
    const user = userEvent.setup();
    renderCart();

    await user.click(screen.getByRole('button', { name: 'login' }));
    await waitFor(() => expect(state()).toHaveTextContent('0 items'));
    expect(JSON.parse(localStorage.getItem('crema_guest_cart'))[0].quantity).toBe(2);
  });

  it.each(['PRODUCT_MANAGER', 'SALES_MANAGER', 'SUPPORT_AGENT'])(
    'never calls the cart API for a %s and keeps the guest items (SCRUM-146)',
    async (role) => {
      saveGuestItems(addGuestItem([], grinder, 2));
      vi.spyOn(authApi, 'login').mockResolvedValueOnce({ user: { ...customer, id: 2, role }, token: 'staff-token' });
      const get = vi.spyOn(cartApi, 'get');
      const merge = vi.spyOn(cartApi, 'merge');
      const user = userEvent.setup();
      renderCart();
      expect(await screen.findByText('2 items, 8398')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'login' }));
      await waitFor(() => expect(state()).toHaveTextContent('0 items'));
      expect(get).not.toHaveBeenCalled();
      expect(merge).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem('crema_guest_cart'))[0].quantity).toBe(2);
    },
  );
});

// SCRUM-142: when the cart cannot be loaded, the page must be able to tell that apart from an
// empty cart. This probe also shows loadError and has a button for reload().
function LoadErrorProbe() {
  const { cart, ready, loadError, reload, addItem } = useCart();
  return (
    <div>
      <p data-testid="state">{ready ? `${cart.itemCount} items, ${cart.subtotal}` : 'loading'}</p>
      <p data-testid="error">{loadError === null ? 'no error' : loadError}</p>
      <button onClick={reload}>reload</button>
      <button onClick={() => addItem(grinder, 2)}>add</button>
    </div>
  );
}

function renderLoadErrorProbe() {
  return render(
    <AuthProvider>
      <CartProvider>
        <LoadErrorProbe />
      </CartProvider>
    </AuthProvider>
  );
}

const errorText = () => screen.getByTestId('error');
const offline = 'Cannot reach the server. Is the backend running?';

// A logged-in user from a saved token, so the cart is loaded from the API at the start.
function logInWithSavedToken() {
  tokenStore.set('saved-token');
  vi.spyOn(authApi, 'me').mockResolvedValueOnce({ user: customer });
}

describe('CartContext load errors (SCRUM-142)', () => {
  it('sets loadError when the saved cart cannot be loaded', async () => {
    logInWithSavedToken();
    vi.spyOn(cartApi, 'get').mockRejectedValueOnce(new Error(offline));
    renderLoadErrorProbe();

    await waitFor(() => expect(errorText()).toHaveTextContent(offline));
    expect(state()).toHaveTextContent('0 items'); // ready is true, the cart is empty
  });

  it('uses the fallback text when the error has no message', async () => {
    logInWithSavedToken();
    vi.spyOn(cartApi, 'get').mockRejectedValueOnce(new Error());
    renderLoadErrorProbe();

    await waitFor(() =>
      expect(errorText()).toHaveTextContent('We could not load your cart. Please try again.')
    );
  });

  it('loads the cart again with reload() and clears loadError', async () => {
    logInWithSavedToken();
    const get = vi
      .spyOn(cartApi, 'get')
      .mockRejectedValueOnce(new Error(offline))
      .mockResolvedValueOnce({ cart: serverCart });
    const user = userEvent.setup();
    renderLoadErrorProbe();
    await waitFor(() => expect(errorText()).toHaveTextContent(offline));

    await user.click(screen.getByRole('button', { name: 'reload' }));
    expect(await screen.findByText('3 items, 12597')).toBeInTheDocument();
    expect(errorText()).toHaveTextContent('no error');
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('keeps the guest items after a failed merge, and reload() merges them', async () => {
    saveGuestItems(addGuestItem([], grinder, 2));
    logInWithSavedToken();
    const merge = vi
      .spyOn(cartApi, 'merge')
      .mockRejectedValueOnce(new Error(offline))
      .mockResolvedValueOnce({ cart: serverCart });
    const user = userEvent.setup();
    renderLoadErrorProbe();

    await waitFor(() => expect(errorText()).toHaveTextContent(offline));
    expect(JSON.parse(localStorage.getItem('crema_guest_cart'))[0].quantity).toBe(2);

    await user.click(screen.getByRole('button', { name: 'reload' }));
    expect(await screen.findByText('3 items, 12597')).toBeInTheDocument();
    expect(merge).toHaveBeenCalledTimes(2);
    expect(merge).toHaveBeenLastCalledWith([{ productId: 40, quantity: 2 }]);
    expect(localStorage.getItem('crema_guest_cart')).toBeNull();
    expect(errorText()).toHaveTextContent('no error');
  });

  it('clears loadError when adding an item works again', async () => {
    logInWithSavedToken();
    vi.spyOn(cartApi, 'get').mockRejectedValueOnce(new Error(offline));
    vi.spyOn(cartApi, 'addItem').mockResolvedValueOnce({ cart: serverCart });
    const user = userEvent.setup();
    renderLoadErrorProbe();
    await waitFor(() => expect(errorText()).toHaveTextContent(offline));

    await user.click(screen.getByRole('button', { name: 'add' }));
    await waitFor(() => expect(errorText()).toHaveTextContent('no error'));
    expect(state()).toHaveTextContent('3 items, 12597');
  });

  it('never sets loadError for a guest', async () => {
    const get = vi.spyOn(cartApi, 'get');
    const user = userEvent.setup();
    renderLoadErrorProbe();
    expect(state()).toHaveTextContent('0 items');

    await user.click(screen.getByRole('button', { name: 'add' }));
    await user.click(screen.getByRole('button', { name: 'reload' }));
    expect(state()).toHaveTextContent('2 items, 8398');
    expect(errorText()).toHaveTextContent('no error');
    expect(get).not.toHaveBeenCalled();
  });
});
