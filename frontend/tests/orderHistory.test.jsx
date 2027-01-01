import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import OrderHistoryPage from '../src/pages/OrderHistoryPage.jsx';
import OrderDetailPage from '../src/pages/OrderDetailPage.jsx';
import { fakeOrdersApi } from '../src/pages/OrderHistoryPage.fakeData.js';
import { ordersApi } from '../src/api/endpoints.js';
import { ToastProvider } from '../src/context/ToastContext.jsx';

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <Routes>
          <Route path="/orders" element={<OrderHistoryPage />} />
          <Route path="/orders/:id" element={<OrderDetailPage />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe('OrderHistoryPage', () => {
  beforeEach(() => {
    vi.spyOn(ordersApi, 'list').mockImplementation(() => fakeOrdersApi.list());
    vi.spyOn(ordersApi, 'get').mockImplementation((id) => fakeOrdersApi.get(id));
  });

  afterEach(() => vi.restoreAllMocks());

  it('lists the orders newest first', async () => {
    renderAt('/orders');
    const rows = await screen.findAllByRole('link', { name: /Order #/ });
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/orders/21', '/orders/17', '/orders/14', '/orders/9']);
  });

  it('shows the status badge, date, items and total of each order', async () => {
    renderAt('/orders');
    const rows = await screen.findAllByRole('link', { name: /Order #/ });
    expect(within(rows[0]).getByText('Processing')).toHaveClass('status-pill', 'status-processing');
    expect(within(rows[1]).getByText('In transit')).toHaveClass('status-in-transit');
    expect(within(rows[2]).getByText('Delivered')).toHaveClass('status-delivered');
    expect(within(rows[2]).getByText('Order #14')).toBeInTheDocument();
    expect(within(rows[2]).getByText(/28 Oct 2026/)).toBeInTheDocument();
    expect(within(rows[2]).getByText(/3 items: Sage The Bambino Plus, Hola Sol Espresso Italiano/)).toBeInTheDocument();
    expect(within(rows[2]).getByText('₺51,097.00')).toBeInTheDocument();
  });

  it('opens the order detail when an order is clicked', async () => {
    const user = userEvent.setup();
    renderAt('/orders');
    await user.click((await screen.findAllByRole('link', { name: /Order #/ }))[1]);
    expect(await screen.findByRole('heading', { level: 1, name: 'Order #17' })).toBeInTheDocument();
  });

  it('shows an empty state when there are no orders', async () => {
    vi.spyOn(ordersApi, 'list').mockResolvedValueOnce({ orders: [] });
    renderAt('/orders');
    expect(await screen.findByText('No orders yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to shop' })).toHaveAttribute('href', '/shop');
  });

  it('shows the error and tries again', async () => {
    const user = userEvent.setup();
    vi.spyOn(ordersApi, 'list').mockRejectedValueOnce(new Error('Cannot reach the server.'));
    renderAt('/orders');
    expect(await screen.findByText('Cannot reach the server.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByRole('link', { name: /Order #/ })).toHaveLength(4);
  });
});

// SCRUM-82 (Ulukan): cancel a PROCESSING order from the history (POST /orders/:id/cancel, SCRUM-81).
describe('OrderHistoryPage cancel button', () => {
  beforeEach(() => {
    vi.spyOn(ordersApi, 'list').mockImplementation(() => fakeOrdersApi.list());
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows Cancel order only on the PROCESSING order', async () => {
    renderAt('/orders');
    await screen.findAllByRole('link', { name: /Order #/ });
    expect(screen.getAllByRole('button', { name: /Cancel order/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Cancel order #21' })).toBeInTheDocument();
  });

  it('asks first, then cancels and shows the order as cancelled', async () => {
    const user = userEvent.setup();
    const processing = (await fakeOrdersApi.get(21)).order;
    const cancel = vi.spyOn(ordersApi, 'cancel').mockResolvedValue({ order: { ...processing, status: 'CANCELLED' } });
    renderAt('/orders');

    await user.click(await screen.findByRole('button', { name: 'Cancel order #21' }));
    expect(screen.getByText('Cancel order #21?')).toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Yes, cancel' }));
    expect(cancel).toHaveBeenCalledWith(21);
    const row = screen.getAllByRole('link', { name: /Order #/ })[0];
    expect(await within(row).findByText('Cancelled')).toHaveClass('status-cancelled');
    expect(screen.queryByRole('button', { name: /Cancel order/ })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Order #21 was cancelled');
  });

  it('Keep order closes the question without cancelling', async () => {
    const user = userEvent.setup();
    const cancel = vi.spyOn(ordersApi, 'cancel');
    renderAt('/orders');

    await user.click(await screen.findByRole('button', { name: 'Cancel order #21' }));
    await user.click(screen.getByRole('button', { name: 'Keep order' }));
    expect(cancel).not.toHaveBeenCalled();
    expect(screen.queryByText('Cancel order #21?')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel order #21' })).toBeInTheDocument();
  });

  it('shows the server message and keeps the order when the cancel fails', async () => {
    const user = userEvent.setup();
    const message = 'This order is IN_TRANSIT, so it can no longer be cancelled';
    vi.spyOn(ordersApi, 'cancel').mockRejectedValue(Object.assign(new Error(message), { status: 400 }));
    renderAt('/orders');

    await user.click(await screen.findByRole('button', { name: 'Cancel order #21' }));
    await user.click(screen.getByRole('button', { name: 'Yes, cancel' }));
    expect(await screen.findByRole('status')).toHaveTextContent(message);
    const row = screen.getAllByRole('link', { name: /Order #/ })[0];
    expect(within(row).getByText('Processing')).toBeInTheDocument();
  });
});

describe('OrderHistoryPage status filter', () => {
  beforeEach(() => {
    vi.spyOn(ordersApi, 'list').mockImplementation(() => fakeOrdersApi.list());
  });

  afterEach(() => vi.restoreAllMocks());

  async function filters() {
    return within(await screen.findByRole('group', { name: 'Filter orders by status' }));
  }

  function orderHrefs() {
    return screen.getAllByRole('link', { name: /Order #/ }).map((row) => row.getAttribute('href'));
  }

  it('shows the five filter buttons with All pressed at the start', async () => {
    renderAt('/orders');
    const buttons = (await filters()).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['All', 'Processing', 'In transit', 'Delivered', 'Cancelled']);
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false']);
  });

  it('Delivered shows only the delivered orders', async () => {
    const user = userEvent.setup();
    renderAt('/orders');
    const group = await filters();
    await user.click(group.getByRole('button', { name: 'Delivered' }));
    expect(orderHrefs()).toEqual(['/orders/14', '/orders/9']);
    expect(group.getByRole('button', { name: 'Delivered' })).toHaveAttribute('aria-pressed', 'true');
    expect(group.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('Processing and In transit show only their own orders', async () => {
    const user = userEvent.setup();
    renderAt('/orders');
    const group = await filters();
    await user.click(group.getByRole('button', { name: 'Processing' }));
    expect(orderHrefs()).toEqual(['/orders/21']);
    await user.click(group.getByRole('button', { name: 'In transit' }));
    expect(orderHrefs()).toEqual(['/orders/17']);
  });

  it('shows a message when no order has the status and goes back to all', async () => {
    const user = userEvent.setup();
    renderAt('/orders');
    const group = await filters();
    await user.click(group.getByRole('button', { name: 'Cancelled' }));
    expect(screen.getByText('No orders with this status')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Order #/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show all orders' }));
    expect(orderHrefs()).toEqual(['/orders/21', '/orders/17', '/orders/14', '/orders/9']);
    expect(group.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows no filter buttons when there are no orders', async () => {
    vi.spyOn(ordersApi, 'list').mockResolvedValueOnce({ orders: [] });
    renderAt('/orders');
    expect(await screen.findByText('No orders yet')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Filter orders by status' })).not.toBeInTheDocument();
  });
});

describe('OrderHistoryPage refunds link', () => {
  beforeEach(() => {
    vi.spyOn(ordersApi, 'list').mockImplementation(() => fakeOrdersApi.list());
  });

  afterEach(() => vi.restoreAllMocks());

  it('links to the refund requests page when there are orders', async () => {
    renderAt('/orders');
    await screen.findAllByRole('link', { name: /Order #/ });
    expect(screen.getByRole('link', { name: 'Refund requests' })).toHaveAttribute('href', '/refunds');
  });

  it('shows no refunds link when there are no orders', async () => {
    vi.spyOn(ordersApi, 'list').mockResolvedValueOnce({ orders: [] });
    renderAt('/orders');
    expect(await screen.findByText('No orders yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Refund requests' })).not.toBeInTheDocument();
  });
});
