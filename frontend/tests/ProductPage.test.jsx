import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ProductPage from '../src/pages/ProductPage.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import { authApi, cartApi, productsApi, wishlistApi } from '../src/api/endpoints.js';
import { tokenStore } from '../src/api/client.js';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { CartProvider } from '../src/context/CartContext.jsx';
import { saveGuestItems } from '../src/utils/cartStorage.js';

// Test product in the Product shape of handbook 8.1 (CRM-EM-1003 from Appendix A).
// The API is mocked below, so no backend or database is needed.
const product = {
  id: 3,
  name: 'Sage The Barista Express Impress',
  model: 'SES876 BSS',
  serialNumber: 'CRM-EM-1003',
  description: 'Espresso machine with a built-in grinder and assisted tamping.',
  quantityInStock: 9,
  price: 99999,
  warrantyStatus: '2 years manufacturer warranty',
  distributor: 'Sage official distributor',
  imageCount: 8,
  popularity: 188,
  categoryId: 1,
  createdAt: '2026-11-05T00:00:00.000Z',
  updatedAt: '2026-11-05T00:00:00.000Z',
  inStock: true,
  category: { id: 1, name: 'Espresso Machines', slug: 'espresso-machines' },
};
const soldOutProduct = { ...product, quantityInStock: 0, inStock: false };

// An error like the one api() in client.js throws.
function apiError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Renders the product page at /products/<id>, with the toast provider it needs.
function renderProduct(id = product.id) {
  return render(
    <MemoryRouter
      initialEntries={[`/products/${id}`]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <ToastProvider>
        <Routes>
          <Route path="/products/:id" element={<ProductPage />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );
}

const addButton = () => screen.getByRole('button', { name: /add to cart/i });

afterEach(() => vi.restoreAllMocks());

describe('ProductPage', () => {
  it('loads the product by the id in the URL', async () => {
    const get = vi.spyOn(productsApi, 'get').mockResolvedValueOnce({ product });
    renderProduct(3);
    expect(screen.getByText('Loading product')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(product.name);
    expect(get).toHaveBeenCalledWith('3');
  });

  it('shows every requirement 9 field', async () => {
    vi.spyOn(productsApi, 'get').mockResolvedValueOnce({ product });
    renderProduct();
    const specs = (await screen.findByText('Serial number')).closest('dl');
    const spec = (label) => within(specs).getByText(label).nextElementSibling;

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(product.name);
    expect(screen.getByText(product.description)).toBeInTheDocument();
    expect(screen.getByText('₺99,999.00')).toBeInTheDocument();
    expect(spec('Product ID')).toHaveTextContent('3');
    expect(spec('Serial number')).toHaveTextContent('CRM-EM-1003');
    expect(spec('Model')).toHaveTextContent('SES876 BSS');
    expect(spec('Warranty')).toHaveTextContent('2 years manufacturer warranty');
    expect(spec('Distributor')).toHaveTextContent('Sage official distributor');
    expect(spec('Stock')).toHaveTextContent('9 units');
    expect(screen.getByText('9 in stock')).toBeInTheDocument();
    expect(screen.getByText('Espresso Machines')).toBeInTheDocument();
  });

  it('shows the old price and the discount when the product is on sale', async () => {
    vi.spyOn(productsApi, 'get').mockResolvedValueOnce({
      product: { ...product, price: 79999.2, listPrice: 99999, discountPercent: 20 },
    });
    renderProduct();
    expect(await screen.findByText('₺79,999.20')).toBeInTheDocument();
    expect(screen.getByText('₺99,999.00').closest('s')).toBeInTheDocument();
    expect(screen.getByText('20% off')).toBeInTheDocument();
  });

  it('links to the category and shows the rating next to a link to the reviews', async () => {
    vi.spyOn(productsApi, 'get').mockResolvedValueOnce({ product: { ...product, averageRating: 4.5, ratingCount: 2 } });
    renderProduct();
    expect(await screen.findByRole('link', { name: 'Espresso Machines' })).toHaveAttribute(
      'href',
      '/shop/machines?category=espresso-machines'
    );
    expect(screen.getByRole('link', { name: /4\.5 from 2 ratings/ })).toHaveAttribute('href', '#reviews');
  });

  it('shows one thumbnail per photo and switches the big photo', async () => {
    vi.spyOn(productsApi, 'get').mockResolvedValueOnce({ product });
    const user = userEvent.setup();
    renderProduct();
    await user.click(await screen.findByRole('button', { name: 'Show photo 3' }));
    expect(screen.getAllByRole('button', { name: /show photo/i })).toHaveLength(8);
    expect(screen.getByAltText(`${product.name}, photo 3`)).toHaveAttribute(
      'src',
      '/images/products/CRM-EM-1003/03.jpg'
    );
  });

  it('lets the quantity go up to the stock only', async () => {
    vi.spyOn(productsApi, 'get').mockResolvedValueOnce({ product });
    const user = userEvent.setup();
    renderProduct();
    const plus = await screen.findByRole('button', { name: 'Increase quantity' });
    for (let i = 0; i < 12; i += 1) await user.click(plus);
    expect(screen.getByLabelText('Quantity')).toHaveTextContent('9');
  });

  it('shows a toast when Add to cart is clicked', async () => {
    vi.spyOn(productsApi, 'get').mockResolvedValueOnce({ product });
    const user = userEvent.setup();
    renderProduct();
    await user.click(await screen.findByRole('button', { name: 'Increase quantity' }));
    expect(addButton()).toBeEnabled();
    await user.click(addButton());
    expect(await screen.findByRole('status')).toHaveTextContent(`Added 2 × ${product.name} to your cart`);
  });

  it('has a disabled Sold out button when the stock is 0 and says it can still be found in search', async () => {
    vi.spyOn(productsApi, 'get').mockResolvedValueOnce({ product: soldOutProduct });
    const user = userEvent.setup();
    renderProduct();
    const soldOutButton = await screen.findByRole('button', { name: 'Sold out' });
    expect(soldOutButton).toBeDisabled();
    expect(screen.getByText(/still find it in search/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase quantity' })).toBeDisabled();
    await user.click(soldOutButton);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows "Product not found" when the API answers 404', async () => {
    vi.spyOn(productsApi, 'get').mockRejectedValueOnce(apiError(404, 'Product not found'));
    renderProduct(12345);
    expect(await screen.findByText('Product not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to shop' })).toHaveAttribute('href', '/shop');
  });

  it('shows the error and loads again on "Try again" when the server is down', async () => {
    vi.spyOn(productsApi, 'get')
      .mockRejectedValueOnce(apiError(0, 'Cannot reach the server. Is the backend running?'))
      .mockResolvedValueOnce({ product });
    const user = userEvent.setup();
    renderProduct();
    expect(await screen.findByText('Could not load this product')).toBeInTheDocument();
    expect(screen.getByText('Cannot reach the server. Is the backend running?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(product.name);
  });
});

// SCRUM-143: the stepper offers only what is left after the units already in the guest cart.
describe('ProductPage with items already in the cart', () => {
  const fourLeft = { ...product, quantityInStock: 4 };

  function renderWithCart(inCart) {
    const { id, name, model, serialNumber, price, imageCount, quantityInStock } = fourLeft;
    saveGuestItems([
      { productId: id, quantity: inCart, product: { id, name, model, serialNumber, price, imageCount, quantityInStock } },
    ]);
    vi.spyOn(productsApi, 'get').mockResolvedValue({ product: fourLeft });
    return render(
      <MemoryRouter initialEntries={['/products/3']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <Routes>
                <Route path="/products/:id" element={<ProductPage />} />
              </Routes>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );
  }

  it('stops the stepper at the stock minus what is in the cart', async () => {
    const user = userEvent.setup();
    renderWithCart(1);
    const plus = await screen.findByRole('button', { name: 'Increase quantity' });
    for (let i = 0; i < 5; i += 1) await user.click(plus);
    expect(screen.getByLabelText('Quantity')).toHaveTextContent('3');
    expect(plus).toBeDisabled();

    await user.click(addButton());
    expect(await screen.findByRole('status')).toHaveTextContent(`Added 3 × ${product.name} to your cart`);
  });

  it('opens the cart instead of adding when the cart already holds all the stock', async () => {
    renderWithCart(4);
    const toCart = await screen.findByRole('link', { name: 'All 4 in your cart' });
    expect(toCart).toHaveAttribute('href', '/cart');
    expect(screen.queryByRole('button', { name: /add to cart/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase quantity' })).toBeDisabled();
  });
});

// SCRUM-161: the product page says what the user can buy: sold out, up to N more, or nothing for staff.
describe('ProductPage buying messages (SCRUM-161)', () => {
  const fourLeft = { ...product, quantityInStock: 4 };

  function renderAs({ role, inCart = 0, shown = fourLeft }) {
    if (role) {
      tokenStore.set('test-token');
      vi.spyOn(authApi, 'me').mockResolvedValue({ user: { id: 9, name: 'Staff', email: 's@crema.com', role } });
    }
    if (inCart) {
      const { id, name, model, serialNumber, price, imageCount, quantityInStock } = shown;
      saveGuestItems([
        { productId: id, quantity: inCart, product: { id, name, model, serialNumber, price, imageCount, quantityInStock } },
      ]);
    }
    vi.spyOn(productsApi, 'get').mockResolvedValue({ product: shown });
    return render(
      <MemoryRouter initialEntries={['/products/3']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <Routes>
                <Route path="/products/:id" element={<ProductPage />} />
              </Routes>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );
  }

  afterEach(() => {
    tokenStore.clear();
    saveGuestItems([]);
  });

  it('says how many more can be added when some are already in the cart', async () => {
    renderAs({ inCart: 1 });
    expect(await screen.findByText('You already have 1 in your cart, so you can add up to 3 more.')).toBeInTheDocument();
  });

  it('shows no "up to" message when the cart has none of this product', async () => {
    renderAs({});
    await screen.findByRole('button', { name: /add to cart/i });
    expect(screen.queryByText(/you can add up to/i)).not.toBeInTheDocument();
  });

  it('shows no "up to" message when the cart already holds all of them', async () => {
    renderAs({ inCart: 4 });
    await screen.findByRole('link', { name: 'All 4 in your cart' });
    expect(screen.queryByText(/you can add up to/i)).not.toBeInTheDocument();
  });

  it('shows the sold out note and a disabled button for a guest', async () => {
    renderAs({ shown: soldOutProduct });
    expect(await screen.findByText(/This product is sold out/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  });

  it.each(['PRODUCT_MANAGER', 'SALES_MANAGER'])('tells a %s that staff cannot buy and hides the buttons', async (role) => {
    renderAs({ role });
    expect(await screen.findByRole('note')).toHaveTextContent(
      'Staff accounts cannot buy products. Log in with a customer account to shop.'
    );
    expect(screen.queryByRole('button', { name: /add to cart/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Increase quantity' })).not.toBeInTheDocument();
  });

  it('shows the staff note instead of the sold out note', async () => {
    renderAs({ role: 'SALES_MANAGER', shown: soldOutProduct });
    expect(await screen.findByRole('note')).toBeInTheDocument();
    expect(screen.queryByText(/This product is sold out, so/)).not.toBeInTheDocument();
  });

  it('keeps the buttons for a customer', async () => {
    vi.spyOn(cartApi, 'get').mockResolvedValue({ cart: { items: [], subtotal: 0, itemCount: 0 } });
    vi.spyOn(wishlistApi, 'list').mockResolvedValue({ products: [] });
    renderAs({ role: 'CUSTOMER' });
    expect(await screen.findByRole('button', { name: /add to cart/i })).toBeEnabled();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
