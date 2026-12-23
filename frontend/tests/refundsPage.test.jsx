import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import RefundsPage, { refundableItems } from '../src/pages/RefundsPage.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import { authApi, ordersApi, refundsApi } from '../src/api/endpoints.js';
import { tokenStore } from '../src/api/client.js';

// SCRUM-127 (req 16): the customer's refunds page. Only the API is mocked; no backend is needed.
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();
const customer = { id: 1, name: 'Demo Customer', email: 'customer@crema.com', role: 'CUSTOMER' };

const grinder = { id: 11, productId: 40, name: 'Zassenhaus Manaos Hand Grinder', model: 'Manaos', quantity: 2, unitPrice: 4199 };
const kettle = { id: 12, productId: 50, name: 'Fellow Stagg EKG Kettle', model: 'EKG', quantity: 1, unitPrice: 7500 };
const machine = { id: 21, productId: 3, name: 'Sage The Barista Express Impress', model: 'SES876', quantity: 1, unitPrice: 99999 };
const moka = { id: 31, productId: 7, name: 'Bialetti Moka Express', model: '1 Cup', quantity: 1, unitPrice: 1299 };
const scale = { id: 41, productId: 9, name: 'Timemore Black Mirror Scale', model: 'Basic', quantity: 1, unitPrice: 2499 };

const delivered = { id: 101, status: 'DELIVERED', createdAt: daysAgo(5), items: [grinder, kettle] };
const tooOld = { id: 102, status: 'DELIVERED', createdAt: daysAgo(31), items: [machine] };
const onTheWay = { id: 103, status: 'IN_TRANSIT', createdAt: daysAgo(2), items: [moka] };
const cancelled = { id: 104, status: 'CANCELLED', createdAt: daysAgo(3), items: [scale] };
const orders = [delivered, tooOld, onTheWay, cancelled];

function refund(overrides) {
  return {
    id: 1,
    orderId: 101,
    orderItemId: kettle.id,
    productId: kettle.productId,
    productName: kettle.name,
    quantity: 1,
    amount: 7500,
    status: 'PENDING',
    createdAt: daysAgo(1),
    decidedAt: null,
    ...overrides,
  };
}

function renderPage({ role = 'CUSTOMER', refunds = [], failFirst = false } = {}) {
  tokenStore.set('test-token');
  vi.spyOn(authApi, 'me').mockResolvedValue({ user: { ...customer, role } });
  const list = vi.spyOn(ordersApi, 'list').mockResolvedValue({ orders });
  const refundList = vi.spyOn(refundsApi, 'list').mockResolvedValue({ refunds });
  if (failFirst) {
    refundList.mockRejectedValueOnce(Object.assign(new Error('Cannot reach the server right now.'), { status: 0 }));
  }
  render(
    <MemoryRouter initialEntries={['/refunds']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/refunds" element={<RefundsPage />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
  return { list, refundList };
}

const returnable = () => screen.getByRole('region', { name: 'Products you can return' });
const requests = () => screen.getByRole('region', { name: 'Your refund requests' });

afterEach(() => {
  vi.restoreAllMocks();
  tokenStore.clear();
});

describe('refundableItems (SCRUM-127 rules)', () => {
  it('keeps only items of delivered orders from the last 30 days without a request', () => {
    const items = refundableItems(orders, [refund()]);
    expect(items.map(({ item }) => item.id)).toEqual([grinder.id]);
  });

  it('counts the 30 days from the purchase date', () => {
    const now = new Date(tooOld.createdAt).getTime() + 29 * DAY;
    expect(refundableItems([tooOld], [], now)).toHaveLength(1);
    expect(refundableItems([tooOld], [], now + 2 * DAY)).toHaveLength(0);
  });
});

describe('RefundsPage (SCRUM-127)', () => {
  it('shows Request refund only for items that can still be returned', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Refunds', level: 1 });

    const buttons = within(returnable()).getAllByRole('button', { name: 'Request refund' });
    expect(buttons).toHaveLength(2); // grinder and kettle of the delivered order
    expect(within(returnable()).getByText(grinder.name)).toBeInTheDocument();
    expect(within(returnable()).queryByText(machine.name)).not.toBeInTheDocument(); // 31 days ago
    expect(within(returnable()).queryByText(moka.name)).not.toBeInTheDocument(); // not delivered
    expect(within(returnable()).queryByText(scale.name)).not.toBeInTheDocument(); // cancelled
    expect(within(requests()).getByText('You have not asked for a refund yet.')).toBeInTheDocument();
  });

  it.each([
    ['PENDING', 'Pending'],
    ['APPROVED', 'Approved'],
    ['REJECTED', 'Rejected'],
  ])('shows a %s request with its status instead of the button', async (status, label) => {
    renderPage({ refunds: [refund({ status, decidedAt: status === 'PENDING' ? null : daysAgo(0) })] });
    await screen.findByRole('heading', { name: 'Refunds', level: 1 });

    expect(within(requests()).getByText(kettle.name)).toBeInTheDocument();
    expect(within(requests()).getByText(label)).toBeInTheDocument();
    expect(within(returnable()).queryByText(kettle.name)).not.toBeInTheDocument();
    expect(within(returnable()).getAllByRole('button', { name: 'Request refund' })).toHaveLength(1);
  });

  it('asks for the quantity once and sends the request', async () => {
    const created = refund({ id: 2, orderItemId: grinder.id, productName: grinder.name, quantity: 1, amount: 4199 });
    const create = vi.spyOn(refundsApi, 'create').mockResolvedValue({ refund: created });
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Refunds', level: 1 });

    const grinderRow = within(returnable()).getByText(grinder.name).closest('li');
    await user.click(within(grinderRow).getByRole('button', { name: 'Request refund' }));
    expect(within(grinderRow).getByLabelText('Quantity')).toHaveTextContent('2');
    await user.click(within(grinderRow).getByRole('button', { name: 'Decrease quantity' }));
    await user.click(within(grinderRow).getByRole('button', { name: 'Send request' }));

    expect(create).toHaveBeenCalledWith({ orderItemId: grinder.id, quantity: 1 });
    expect(await within(requests()).findByText('Pending')).toBeInTheDocument();
    expect(within(returnable()).queryByText(grinder.name)).not.toBeInTheDocument();
  });

  it('does not ask for a quantity when only one was bought', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Refunds', level: 1 });

    const kettleRow = within(returnable()).getByText(kettle.name).closest('li');
    await user.click(within(kettleRow).getByRole('button', { name: 'Request refund' }));
    expect(within(kettleRow).queryByLabelText('Quantity')).not.toBeInTheDocument();
    expect(within(kettleRow).getByRole('button', { name: 'Send request' })).toBeEnabled();
  });

  it("shows the API's reason when the request is refused, and keeps the button", async () => {
    vi.spyOn(refundsApi, 'create').mockRejectedValue(
      Object.assign(new Error('Refunds are only possible within 30 days of purchase'), { status: 400 })
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Refunds', level: 1 });

    const kettleRow = within(returnable()).getByText(kettle.name).closest('li');
    await user.click(within(kettleRow).getByRole('button', { name: 'Request refund' }));
    await user.click(within(kettleRow).getByRole('button', { name: 'Send request' }));

    expect(await within(kettleRow).findByRole('alert')).toHaveTextContent('Refunds are only possible within 30 days of purchase');
    expect(within(kettleRow).getByRole('button', { name: 'Send request' })).toBeEnabled();
  });

  it('shows the error and loads again on Try again', async () => {
    renderPage({ failFirst: true });
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'Could not load your refunds' })).toBeInTheDocument();
    expect(screen.getByText('Cannot reach the server right now.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Refunds', level: 1 })).toBeInTheDocument();
  });

  it('tells staff that refunds are for customers and does not call the API', async () => {
    const { refundList } = renderPage({ role: 'SALES_MANAGER' });
    expect(await screen.findByRole('heading', { name: 'Refunds are for customer accounts' })).toBeInTheDocument();
    expect(refundList).not.toHaveBeenCalled();
  });
});
