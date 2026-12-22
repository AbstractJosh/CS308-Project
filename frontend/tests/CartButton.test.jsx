import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CartButton from '../src/components/CartButton.jsx';
import { CartProvider } from '../src/context/CartContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';

vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => ({ user: null, loading: false }) }));

const product = { id: 7, name: 'Moka Pot', price: 900, quantityInStock: 3, inStock: true };
const button = (name) => screen.getByRole('button', { name });

function renderButton() {
  return render(
    <ToastProvider>
      <CartProvider>
        <CartButton product={product} />
      </CartProvider>
    </ToastProvider>
  );
}

describe('CartButton', () => {
  beforeEach(() => localStorage.clear());

  it('turns into trash, number and plus, and stops at the stock', async () => {
    const user = userEvent.setup();
    const { container } = renderButton();
    const count = () => container.querySelector('.cart-button-count')?.textContent;

    await user.click(button('Add Moka Pot to cart'));
    await waitFor(() => expect(count()).toBe('1 in cart'));
    const plus = button('Add one more Moka Pot');
    expect(plus).toHaveFocus();

    await user.click(plus);
    await user.click(plus);
    await waitFor(() => expect(count()).toBe('3 in cart'));
    expect(plus).toBeDisabled();
  });

  it('takes all of them out with the trash can', async () => {
    const user = userEvent.setup();
    const first = renderButton();
    await user.click(button('Add Moka Pot to cart'));
    await user.click(await screen.findByRole('button', { name: 'Add one more Moka Pot' }));
    first.unmount();

    renderButton(); // still in the cart after a reload
    await user.click(button('Remove Moka Pot from cart'));
    expect(await screen.findByRole('button', { name: 'Add Moka Pot to cart' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('Moka Pot was removed from your cart');
  });
});
