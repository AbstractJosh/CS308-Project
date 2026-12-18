import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DeliveriesPage from '../src/pages/admin/DeliveriesPage.jsx';
import { adminApi } from '../src/api/endpoints.js';

// SCRUM-57: the product manager's delivery list (req 12). Only the API call is mocked.
const open = {
  id: 7,
  orderId: 3,
  customerId: 1,
  productId: 40,
  productName: 'Zassenhaus Manaos Hand Grinder',
  quantity: 2,
  totalPrice: 8398,
  deliveryAddress: 'Orta Mahalle, Tuzla, Istanbul',
  completed: false,
  orderStatus: 'IN_TRANSIT',
};
const done = { ...open, id: 4, orderId: 2, productName: 'Bialetti Thermos 750 ml Grey', quantity: 1, totalPrice: 1799, completed: true, orderStatus: 'DELIVERED' };

afterEach(() => vi.restoreAllMocks());

describe('DeliveriesPage', () => {
  it('shows the open deliveries first, with every handbook field', async () => {
    const list = vi.spyOn(adminApi, 'deliveries').mockResolvedValue({ deliveries: [open] });
    render(<DeliveriesPage />);
    expect(list).toHaveBeenCalledWith(false);

    // SCRUM-139: the order's own fields are on top of its block, the product fields in its row.
    const row = (await screen.findByText('Zassenhaus Manaos Hand Grinder')).closest('tr');
    for (const text of ['#7', 'Product #40', '2', '₺8,398.00', 'No']) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    const order = screen.getByRole('rowgroup', { name: 'Order #3' });
    for (const text of ['Order #3', 'Customer #1', '1 product', 'Orta Mahalle, Tuzla, Istanbul', 'In transit']) {
      expect(within(order).getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'To deliver' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches to completed and all deliveries', async () => {
    const list = vi
      .spyOn(adminApi, 'deliveries')
      .mockResolvedValueOnce({ deliveries: [open] })
      .mockResolvedValueOnce({ deliveries: [done] })
      .mockResolvedValueOnce({ deliveries: [open, done] });
    const user = userEvent.setup();
    render(<DeliveriesPage />);
    await screen.findByText('Zassenhaus Manaos Hand Grinder');

    await user.click(screen.getByRole('button', { name: 'Completed' }));
    const row = (await screen.findByText('Bialetti Thermos 750 ml Grey')).closest('tr');
    expect(within(row).getByText('Yes')).toBeInTheDocument();
    expect(within(screen.getByRole('rowgroup', { name: 'Order #2' })).getByText('Delivered')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith(true);

    await user.click(screen.getByRole('button', { name: 'All' }));
    await screen.findByText('Zassenhaus Manaos Hand Grinder');
    expect(screen.getAllByRole('row')).toHaveLength(5); // header + 2 orders, each with its own row and 1 product
    expect(list).toHaveBeenLastCalledWith(undefined);
  });

  it('says when there is nothing to deliver', async () => {
    vi.spyOn(adminApi, 'deliveries').mockResolvedValue({ deliveries: [] });
    render(<DeliveriesPage />);
    expect(await screen.findByText('Nothing to deliver right now. New orders show up here.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the error and loads again with Try again', async () => {
    const list = vi
      .spyOn(adminApi, 'deliveries')
      .mockRejectedValueOnce(new Error('Cannot reach the server. Is the backend running?'))
      .mockResolvedValueOnce({ deliveries: [open] });
    const user = userEvent.setup();
    render(<DeliveriesPage />);
    expect(await screen.findByText('Cannot reach the server. Is the backend running?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Zassenhaus Manaos Hand Grinder')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });
});

// SCRUM-60: the product manager moves an order forward from the list (req 12).
describe('DeliveriesPage order status buttons', () => {
  const processing = { ...open, id: 8, orderId: 5, orderStatus: 'PROCESSING' };

  it('shows the next step for each order and nothing for delivered ones', async () => {
    vi.spyOn(adminApi, 'deliveries').mockResolvedValue({ deliveries: [processing, open, done] });
    render(<DeliveriesPage />);
    expect(await screen.findByRole('button', { name: 'Mark in transit: order #5' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark delivered: order #3' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /order #2/ })).not.toBeInTheDocument();
  });

  it('groups the rows of one order under it, with one button for the whole order', async () => {
    const second = { ...open, id: 9, productId: 41, productName: 'Hario V60 Dripper', quantity: 1, totalPrice: 650 };
    vi.spyOn(adminApi, 'deliveries').mockResolvedValue({ deliveries: [open, processing, second] });
    render(<DeliveriesPage />);
    const order = await screen.findByRole('rowgroup', { name: 'Order #3' });
    expect(within(order).getByText('Zassenhaus Manaos Hand Grinder')).toBeInTheDocument();
    expect(within(order).getByText('Hario V60 Dripper')).toBeInTheDocument();
    expect(within(order).getByText('2 products')).toBeInTheDocument();
    expect(within(order).getAllByRole('button')).toHaveLength(1);
    // The orders keep the order the API sent them in.
    const names = screen.getAllByRole('rowgroup', { name: /^Order #/ }).map((group) => group.getAttribute('aria-label'));
    expect(names).toEqual(['Order #3', 'Order #5']);
  });

  it('moves the whole order and reloads the list', async () => {
    const list = vi
      .spyOn(adminApi, 'deliveries')
      .mockResolvedValueOnce({ deliveries: [open] })
      .mockResolvedValueOnce({ deliveries: [] });
    const move = vi.spyOn(adminApi, 'updateOrderStatus').mockResolvedValue({ order: { id: 3, status: 'DELIVERED' } });
    render(<DeliveriesPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mark delivered: order #3' }));
    expect(move).toHaveBeenCalledWith(3, 'DELIVERED');
    expect(await screen.findByText('Nothing to deliver right now. New orders show up here.')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('shows the server message when a move is refused and keeps the list', async () => {
    vi.spyOn(adminApi, 'deliveries').mockResolvedValue({ deliveries: [open] });
    vi.spyOn(adminApi, 'updateOrderStatus').mockRejectedValue(new Error('This order is DELIVERED and cannot be moved any more'));
    render(<DeliveriesPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mark delivered: order #3' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Order #3: This order is DELIVERED and cannot be moved any more');
    expect(screen.getByText('Zassenhaus Manaos Hand Grinder')).toBeInTheDocument();
  });
});
