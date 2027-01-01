import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import PricingPage from '../src/pages/admin/PricingPage.jsx';
import { fakeProducts } from '../src/pages/admin/ProductsPage.fakeData.js';
import { adminPricingApi } from '../src/api/endpoints.js';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import { useAuth } from '../src/context/AuthContext.jsx';

vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: vi.fn(() => ({ user: null })) }));

const JURA = 'Jura E6 Piano Black';
const SAGE = 'Sage The Barista Express Impress';

function renderPage() {
  return render(
    <ToastProvider>
      <PricingPage />
    </ToastProvider>
  );
}

const cellsOf = (name) =>
  within(screen.getByRole('checkbox', { name: `Pick ${name}` }).closest('tr'))
    .getAllByRole('cell')
    .slice(2)
    .map((cell) => cell.textContent);
const pick = (name) => screen.findByRole('checkbox', { name: `Pick ${name}` });
const rateInput = () => screen.getByLabelText('Discount (%)');
const applyButton = () => screen.getByRole('button', { name: 'Apply discount' });

const products = fakeProducts.map((product) => ({ ...product, listPrice: product.price, discountPercent: 0 }));

async function saveDiscount(id, discountPercent) {
  const product = products.find((item) => item.id === id);
  const price = Math.round(product.listPrice * (100 - discountPercent)) / 100;
  return { product: { ...product, discountPercent, price }, notified: 0 };
}

let list;
let setDiscount;

describe('Admin PricingPage', () => {
  beforeEach(() => {
    list = vi.spyOn(adminPricingApi, 'list').mockResolvedValue({ products });
    setDiscount = vi.spyOn(adminPricingApi, 'setDiscount').mockImplementation(saveDiscount);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    useAuth.mockReturnValue({ user: null });
  });

  it('lists the products with their list price and no discount', async () => {
    renderPage();
    await pick(JURA);
    expect(cellsOf(JURA)).toEqual(['₺79,999.00', '-', '₺79,999.00', '-']);
    expect(screen.getAllByRole('row')).toHaveLength(9);
  });

  it('reads the products and saves the discount through the admin API', async () => {
    list.mockRestore();
    setDiscount.mockRestore();
    const saved = { ...products[0], discountPercent: 25, price: 74999.25 };
    const fetchMock = vi.fn(async (url, options = {}) => ({
      ok: true,
      status: 200,
      json: async () => (options.method === 'PATCH' ? { product: saved, notified: 0 } : { products }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderPage();
    await user.click(await pick(SAGE));
    await user.type(rateInput(), '25');
    await user.click(applyButton());
    expect(await screen.findByText('25% discount saved: 1 product')).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/products');
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/admin/products/3/price');
    expect(options.method).toBe('PATCH');
    expect(JSON.parse(options.body)).toEqual({ discountPercent: 25 });
    expect(cellsOf(SAGE)).toEqual(['₺99,999.00', '25%', '₺74,999.25', '-']);
  });

  it('shows the new price of the picked products before saving', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await pick(JURA));
    await user.type(rateInput(), '15');
    expect(cellsOf(JURA)).toEqual(['₺79,999.00', '-', '₺79,999.00', '₺67,999.15']);
    expect(cellsOf(SAGE)[3]).toBe('-');
    expect(screen.getByText(/1 product picked/)).toBeInTheDocument();
    expect(setDiscount).not.toHaveBeenCalled();
  });

  it('saves the discount for every picked product', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await pick(JURA));
    await user.click(await pick(SAGE));
    await user.type(rateInput(), '20');
    await user.click(applyButton());
    expect(await screen.findByText('20% discount saved: 2 products')).toBeInTheDocument();
    expect(setDiscount.mock.calls.map(([, rate]) => rate)).toEqual([20, 20]);
    expect(cellsOf(JURA)).toEqual(['₺79,999.00', '20%', '₺63,999.20', '-']);
    expect(cellsOf(SAGE)).toEqual(['₺99,999.00', '20%', '₺79,999.20', '-']);
    expect(rateInput()).toHaveValue('');
    expect(await pick(JURA)).not.toBeChecked();
  });

  it('counts a second discount from the list price, not from the lowered price', async () => {
    const user = userEvent.setup();
    renderPage();
    for (const rate of ['50', '10']) {
      await user.click(await pick(JURA));
      await user.type(rateInput(), rate);
      await user.click(applyButton());
      await screen.findByText(`${rate}% discount saved: 1 product`);
    }
    expect(cellsOf(JURA)).toEqual(['₺79,999.00', '10%', '₺71,999.10', '-']);
  });

  it('removes the discount with 0', async () => {
    const user = userEvent.setup();
    renderPage();
    for (const rate of ['30', '0']) {
      await user.click(await pick(JURA));
      await user.type(rateInput(), rate);
      await user.click(applyButton());
      await screen.findByText(rate === '0' ? 'Discount removed: 1 product' : '30% discount saved: 1 product');
    }
    expect(cellsOf(JURA)).toEqual(['₺79,999.00', '-', '₺79,999.00', '-']);
  });

  it.each(['', '100', '-5', '12.5', 'abc'])('does not accept "%s" as a discount', async (text) => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await pick(JURA));
    if (text) await user.type(rateInput(), text);
    await user.click(applyButton());
    expect(screen.getByRole('alert')).toHaveTextContent('Discount must be a whole number from 0 to 99');
    expect(rateInput()).toHaveAttribute('aria-invalid', 'true');
    expect(cellsOf(JURA)[3]).toBe('-');
    expect(setDiscount).not.toHaveBeenCalled();
  });

  it('asks to pick a product first', async () => {
    const user = userEvent.setup();
    renderPage();
    await pick(JURA);
    await user.type(rateInput(), '10');
    await user.click(applyButton());
    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one product');
  });

  it('picks and clears every product with one box', async () => {
    const user = userEvent.setup();
    renderPage();
    const all = await screen.findByRole('checkbox', { name: 'Pick all products' });
    await user.click(all);
    expect(screen.getByText(/8 products picked/)).toBeInTheDocument();
    await user.click(await pick(JURA));
    expect(all).not.toBeChecked();
    await user.click(all);
    await user.click(all);
    expect(screen.getByText(/0 products picked/)).toBeInTheDocument();
  });

  it('keeps a product picked when its discount could not be saved', async () => {
    const user = userEvent.setup();
    renderPage();
    const jura = await pick(JURA);
    setDiscount.mockImplementation((id, rate) =>
      id === 3 ? Promise.reject(new Error('Product not found')) : saveDiscount(id, rate)
    );
    await user.click(jura);
    await user.click(await pick(SAGE));
    await user.type(rateInput(), '20');
    await user.click(applyButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(`Saved 1 of 2. ${SAGE}: Product not found`);
    expect(await pick(SAGE)).toBeChecked();
    expect(jura).not.toBeChecked();
    expect(rateInput()).toHaveValue('20');
    expect(cellsOf(JURA)[1]).toBe('20%');
  });

  describe('products waiting for a price', () => {
    const waitingJura = { ...products.find((item) => item.name === JURA), price: null, listPrice: null, cost: 41000 };
    const withWaiting = products.map((item) => (item.id === waitingJura.id ? waitingJura : item));
    const priceInput = () => screen.findByRole('textbox', { name: `Price for ${JURA}` });
    const setButton = () => screen.getByRole('button', { name: `Set price for ${JURA}` });
    let setListPrice;

    beforeEach(() => {
      list.mockResolvedValue({ products: withWaiting });
      setListPrice = vi
        .spyOn(adminPricingApi, 'setListPrice')
        .mockImplementation(async (id, listPrice) => ({
          product: { ...waitingJura, price: listPrice, listPrice },
          notified: 0,
        }));
    });

    it('lists them first with their cost and leaves them out of the discount', async () => {
      const user = userEvent.setup();
      renderPage();
      expect((await priceInput()).closest('tr')).toBe(screen.getAllByRole('row')[1]);
      expect(screen.getByText('Cost: ₺41,000.00')).toBeInTheDocument();
      expect(screen.getByText(/^1 product is waiting for a price\./)).toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: `Pick ${JURA}` })).not.toBeInTheDocument();

      const all = screen.getByRole('checkbox', { name: 'Pick all products' });
      await user.click(all);
      expect(screen.getByText(/7 products picked/)).toBeInTheDocument();
      expect(all).toBeChecked();
    });

    it('sets the first price, and then the product can get a discount', async () => {
      const user = userEvent.setup();
      renderPage();
      await user.type(await priceInput(), ' 79999.50 ');
      await user.click(setButton());

      expect(await screen.findByText(`Price saved: ${JURA}`)).toBeInTheDocument();
      expect(setListPrice).toHaveBeenCalledExactlyOnceWith(9, 79999.5);
      expect(cellsOf(JURA)).toEqual(['₺79,999.50', '-', '₺79,999.50', '-']);
      expect(screen.queryByText(/waiting for a price/)).not.toBeInTheDocument();
      expect(await pick(JURA)).toBeEnabled();
    });

    it.each(['', '0', '-5', '12.345', '12,50', 'abc'])('does not accept "%s" as a price', async (text) => {
      const user = userEvent.setup();
      renderPage();
      const input = await priceInput();
      if (text) await user.type(input, text);
      await user.click(setButton());
      expect(screen.getByRole('alert')).toHaveTextContent('Price must be a number above 0 with at most 2 decimals');
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(setListPrice).not.toHaveBeenCalled();
    });

    it('keeps the typed price when it could not be saved', async () => {
      const user = userEvent.setup();
      setListPrice.mockRejectedValue(new Error('Product not found'));
      renderPage();
      const input = await priceInput();
      await user.type(input, '500');
      await user.click(setButton());
      expect(await screen.findByRole('alert')).toHaveTextContent('Product not found');
      expect(input).toHaveValue('500');
      expect(setButton()).toBeEnabled();
    });

    it('sends the list price to the price API', async () => {
      setListPrice.mockRestore();
      const fetchMock = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ product: { ...waitingJura, price: 500, listPrice: 500 }, notified: 0 }),
      }));
      vi.stubGlobal('fetch', fetchMock);
      await adminPricingApi.setListPrice(9, 500);
      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/admin/products/9/price');
      expect(options.method).toBe('PATCH');
      expect(JSON.parse(options.body)).toEqual({ listPrice: 500 });
    });
  });

  it('shows the load error and tries again', async () => {
    const user = userEvent.setup();
    list.mockRejectedValueOnce(new Error('Cannot reach the server right now.'));
    renderPage();
    expect(await screen.findByText('Cannot reach the server right now.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await pick(JURA)).toBeInTheDocument();
  });

  it.each([
    ['SALES_MANAGER', true],
    ['PRODUCT_MANAGER', false],
  ])('at /admin/pricing, %s sees the page: %s', async (role, allowed) => {
    useAuth.mockReturnValue({ user: { id: 1, name: 'Staff', role } });
    render(
      <MemoryRouter initialEntries={['/admin/pricing']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    );
    if (allowed) {
      expect(await screen.findByRole('heading', { name: 'Product discounts' })).toBeInTheDocument();
    } else {
      expect(screen.queryByRole('heading', { name: 'Product discounts' })).not.toBeInTheDocument();
    }
  });
});
