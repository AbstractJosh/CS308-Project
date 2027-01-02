import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import OrderDetailPage from '../src/pages/OrderDetailPage.jsx';
import { fakeOrdersApi } from '../src/pages/OrderHistoryPage.fakeData.js';
import { ordersApi } from '../src/api/endpoints.js';
import * as invoicePdf from '../src/utils/invoicePdf.js';
import { ToastProvider } from '../src/context/ToastContext.jsx';

function renderAt(path) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/orders/:id" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

describe('OrderDetailPage', () => {
  beforeEach(() => {
    vi.spyOn(ordersApi, 'get').mockImplementation((id) => fakeOrdersApi.get(id));
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows the items with the prices paid and line totals', async () => {
    renderAt('/orders/14');
    expect(await screen.findByRole('heading', { level: 1, name: 'Order #14' })).toBeInTheDocument();
    const itemsSection = screen.getByRole('heading', { name: 'Items' }).parentElement;
    const items = within(within(itemsSection).getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[1]).getByRole('link', { name: 'Hola Sol Espresso Italiano Beans 250 g' })).toHaveAttribute(
      'href',
      '/products/31'
    );
    expect(within(items[1]).getByText('2 × ₺549.00')).toBeInTheDocument();
    expect(within(items[1]).getByText('₺1,098.00')).toBeInTheDocument();
  });

  it('shows the status, total, card, address and delivery date', async () => {
    renderAt('/orders/14');
    await screen.findByRole('heading', { level: 1, name: 'Order #14' });
    expect(screen.getByText('Delivered', { selector: '.status-pill' })).toHaveClass('status-delivered');
    expect(screen.getByText('Placed on 28 Oct 2026')).toBeInTheDocument();
    expect(screen.getByText('₺51,097.00')).toBeInTheDocument();
    expect(screen.getByText('Ending in 4242')).toBeInTheDocument();
    expect(screen.getByText('Sabancı University, Orta Mahalle, Tuzla, İstanbul')).toBeInTheDocument();
    expect(within(screen.getByRole('complementary')).getByText('2 Nov 2026')).toBeInTheDocument();
  });

  it('leaves out the delivery date while the order is on its way', async () => {
    renderAt('/orders/17');
    await screen.findByRole('heading', { level: 1, name: 'Order #17' });
    expect(screen.getByText('In transit', { selector: '.status-pill' })).toHaveClass('status-in-transit');
    expect(screen.queryByText('Delivered on')).not.toBeInTheDocument();
  });

  it('downloads the invoice of the order, and shows the reason when that fails', async () => {
    const user = userEvent.setup();
    const { order } = await fakeOrdersApi.get(14);
    const invoice = { id: 9, invoiceNumber: 'INV-000014' };
    ordersApi.get.mockResolvedValueOnce({ order: { ...order, invoice } });
    const download = vi.spyOn(invoicePdf, 'downloadInvoicePdf').mockResolvedValueOnce();
    renderAt('/orders/14');

    await user.click(await screen.findByRole('button', { name: 'Download invoice' }));
    expect(download).toHaveBeenCalledWith(invoice);

    download.mockRejectedValueOnce(new Error('Invoice not found'));
    await user.click(await screen.findByRole('button', { name: 'Download invoice' }));
    expect(await screen.findByText('Invoice not found')).toBeInTheDocument();
  });

  it('shows a message for an order that does not exist', async () => {
    renderAt('/orders/999');
    expect(await screen.findByText('Order not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to orders' })).toHaveAttribute('href', '/orders');
  });

  it('shows other errors with a way to try again', async () => {
    vi.spyOn(ordersApi, 'get').mockRejectedValueOnce(new Error('Cannot reach the server.'));
    renderAt('/orders/14');
    expect(await screen.findByText('Cannot reach the server.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows the processing step as current with the placed date', async () => {
    renderAt('/orders/21');
    await screen.findByRole('heading', { level: 1, name: 'Order #21' });
    const steps = within(screen.getByRole('list', { name: 'Order progress' })).getAllByRole('listitem');
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    expect(within(steps[0]).getByText('10 Nov 2026')).toBeInTheDocument();
    expect(steps[2].querySelector('.order-step-date')).toBeNull();
  });

  it('marks processing as done and in transit as current for an order on its way', async () => {
    renderAt('/orders/17');
    await screen.findByRole('heading', { level: 1, name: 'Order #17' });
    const steps = within(screen.getByRole('list', { name: 'Order progress' })).getAllByRole('listitem');
    expect(steps[0]).toHaveClass('order-step-done');
    expect(steps[1]).toHaveClass('order-step-current');
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
    expect(steps[2]).not.toHaveClass('order-step-done');
    expect(steps[2]).not.toHaveClass('order-step-current');
  });

  it('shows the delivered step as current with the delivered date', async () => {
    renderAt('/orders/14');
    await screen.findByRole('heading', { level: 1, name: 'Order #14' });
    const steps = within(screen.getByRole('list', { name: 'Order progress' })).getAllByRole('listitem');
    expect(steps[0]).toHaveClass('order-step-done');
    expect(steps[1]).toHaveClass('order-step-done');
    expect(steps[2]).toHaveAttribute('aria-current', 'step');
    expect(within(steps[2]).getByText('2 Nov 2026')).toBeInTheDocument();
  });

  it('shows a note instead of the steps for a cancelled order', async () => {
    const order = { ...(await fakeOrdersApi.get(21)).order, status: 'CANCELLED' };
    vi.spyOn(ordersApi, 'get').mockResolvedValue({ order });
    renderAt('/orders/21');
    await screen.findByRole('heading', { level: 1, name: 'Order #21' });
    expect(screen.queryByRole('list', { name: 'Order progress' })).not.toBeInTheDocument();
    expect(screen.getByText('This order was cancelled.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
  });

  it('offers cancel only while the order is processing', async () => {
    const { unmount } = renderAt('/orders/21');
    expect(await screen.findByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    unmount();
    const transit = renderAt('/orders/17');
    await screen.findByRole('heading', { level: 1, name: 'Order #17' });
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
    transit.unmount();
    renderAt('/orders/14');
    await screen.findByRole('heading', { level: 1, name: 'Order #14' });
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
  });

  it('cancels a processing order after the question is confirmed', async () => {
    const user = userEvent.setup();
    const cancelled = { ...(await fakeOrdersApi.get(21)).order, status: 'CANCELLED' };
    const cancel = vi.spyOn(ordersApi, 'cancel').mockResolvedValue({ order: cancelled });
    renderAt('/orders/21');
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }));
    expect(screen.getByText('Cancel order #21?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, cancel' }));
    expect(cancel).toHaveBeenCalledWith(21);
    expect(await screen.findByText('Cancelled', { selector: '.status-pill' })).toHaveClass('status-cancelled');
    expect(screen.getByRole('status')).toHaveTextContent('Order #21 was cancelled');
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yes, cancel' })).not.toBeInTheDocument();
    expect(screen.queryByText('Cancel order #21?')).not.toBeInTheDocument();
  });

  it('closes the question without cancelling when the order is kept', async () => {
    const user = userEvent.setup();
    const cancel = vi.spyOn(ordersApi, 'cancel');
    renderAt('/orders/21');
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }));
    await user.click(screen.getByRole('button', { name: 'Keep order' }));
    expect(screen.queryByText('Cancel order #21?')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('shows the server message when the cancel fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(ordersApi, 'cancel').mockRejectedValue(
      new Error('This order is IN_TRANSIT, so it can no longer be cancelled')
    );
    renderAt('/orders/21');
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }));
    await user.click(screen.getByRole('button', { name: 'Yes, cancel' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'This order is IN_TRANSIT, so it can no longer be cancelled'
    );
    expect(screen.getByRole('status')).toHaveClass('toast-error');
    expect(screen.getByText('Processing', { selector: '.status-pill' })).toHaveClass('status-processing');
    expect(screen.getByText('Cancel order #21?')).toBeInTheDocument();
  });

  it('links every delivered item to its product page for a review', async () => {
    renderAt('/orders/14');
    await screen.findByRole('heading', { level: 1, name: 'Order #14' });
    const links = screen.getAllByRole('link', { name: 'Rate and review' });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/products/5');
    expect(links[1]).toHaveAttribute('href', '/products/31');
  });

  it('shows no review links before the order is delivered', async () => {
    renderAt('/orders/21');
    await screen.findByRole('heading', { level: 1, name: 'Order #21' });
    expect(screen.queryByRole('link', { name: 'Rate and review' })).not.toBeInTheDocument();
  });
});
