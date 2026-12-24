import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import PricingPage from '../src/pages/admin/PricingPage.jsx';
import { fakePricingApi, resetFakePricing } from '../src/pages/admin/PricingPage.fakeData.js';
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

describe('Admin PricingPage', () => {
  beforeEach(() => resetFakePricing());

  afterEach(() => {
    vi.restoreAllMocks();
    useAuth.mockReturnValue({ user: null });
  });

  it('lists the products with their list price and no discount', async () => {
    renderPage();
    await pick(JURA);
    expect(cellsOf(JURA)).toEqual(['₺79,999.00', '-', '₺79,999.00', '-']);
    expect(screen.getAllByRole('row')).toHaveLength(9);
    expect(screen.getByText(/^Sample data/)).toBeInTheDocument();
  });

  it('shows the new price of the picked products before saving', async () => {
    const setDiscount = vi.spyOn(fakePricingApi, 'setDiscount');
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
    const setDiscount = vi.spyOn(fakePricingApi, 'setDiscount');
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
    const setDiscount = vi.spyOn(fakePricingApi, 'setDiscount');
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
    const save = fakePricingApi.setDiscount;
    const user = userEvent.setup();
    renderPage();
    const jura = await pick(JURA);
    vi.spyOn(fakePricingApi, 'setDiscount').mockImplementation((id, rate) =>
      id === 3 ? Promise.reject(new Error('Product not found')) : save(id, rate)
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

  it('shows the load error and tries again', async () => {
    const user = userEvent.setup();
    vi.spyOn(fakePricingApi, 'list').mockRejectedValueOnce(new Error('Cannot reach the server right now.'));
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
