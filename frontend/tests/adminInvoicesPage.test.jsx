import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import InvoicesPage from '../src/pages/admin/InvoicesPage.jsx';
import { adminInvoicesApi } from '../src/api/endpoints.js';
import { downloadInvoicePdf } from '../src/utils/invoicePdf.js';
import { openInvoicePdf } from '../src/utils/openInvoicePdf.js';
import { useAuth } from '../src/context/AuthContext.jsx';

vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: vi.fn(() => ({ user: null })) }));
vi.mock('../src/utils/invoicePdf.js', () => ({ downloadInvoicePdf: vi.fn() }));
vi.mock('../src/utils/openInvoicePdf.js', () => ({ openInvoicePdf: vi.fn() }));

const invoices = [
  {
    id: 12,
    invoiceNumber: 'INV-000031',
    orderId: 31,
    total: 12499.5,
    createdAt: '2026-12-02T22:30:00.000Z',
    customer: { id: 4, name: 'Ada Yılmaz', email: 'ada@example.com' },
  },
  {
    id: 9,
    invoiceNumber: 'INV-000027',
    orderId: 27,
    total: 279,
    createdAt: '2026-11-20T09:00:00.000Z',
    customer: { id: 5, name: 'Can Demir', email: 'can@example.com' },
  },
];

let list;

beforeEach(() => {
  list = vi.spyOn(adminInvoicesApi, 'list').mockResolvedValue({ invoices });
  downloadInvoicePdf.mockReset().mockResolvedValue();
  openInvoicePdf.mockReset().mockResolvedValue();
});

afterEach(() => {
  vi.restoreAllMocks();
  useAuth.mockReturnValue({ user: null });
});

const setDate = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Admin InvoicesPage', () => {
  it('lists every invoice with its date, customer, order and total', async () => {
    render(<InvoicesPage />);
    const row = (await screen.findByText('INV-000031')).closest('tr');
    expect(within(row).getByText('3 Dec 2026')).toBeInTheDocument();
    expect(within(row).getByText('Ada Yılmaz')).toBeInTheDocument();
    expect(within(row).getByText('ada@example.com')).toBeInTheDocument();
    expect(within(row).getByText('#31')).toBeInTheDocument();
    expect(within(row).getByText('₺12,499.50')).toBeInTheDocument();
    expect(screen.getByText('2 INVOICES')).toBeInTheDocument();
    expect(screen.getByText('All dates')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({ from: '', to: '' });
  });

  it('asks for the invoices between the two dates only when Show invoices is pressed', async () => {
    const user = userEvent.setup();
    render(<InvoicesPage />);
    await screen.findByText('INV-000031');
    setDate('From', '2026-12-01');
    setDate('To', '2026-12-31');
    expect(list).toHaveBeenCalledTimes(1);
    list.mockResolvedValueOnce({ invoices: [invoices[0]] });
    await user.click(screen.getByRole('button', { name: 'Show invoices' }));
    expect(await screen.findByText('1 INVOICE')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith({ from: '2026-12-01', to: '2026-12-31' });
    expect(screen.getByText('From 1 Dec 2026 to 31 Dec 2026')).toBeInTheDocument();
    expect(screen.queryByText('INV-000027')).not.toBeInTheDocument();
  });

  it('goes back to every invoice with All dates', async () => {
    const user = userEvent.setup();
    render(<InvoicesPage />);
    await screen.findByText('INV-000031');
    setDate('From', '2026-12-01');
    await user.click(screen.getByRole('button', { name: 'Show invoices' }));
    expect(await screen.findByText('From 1 Dec 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'All dates' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ from: '', to: '' }));
    expect(screen.getByLabelText('From')).toHaveValue('');
  });

  it('does not ask the API when the start date is after the end date', async () => {
    const user = userEvent.setup();
    render(<InvoicesPage />);
    await screen.findByText('INV-000031');
    setDate('From', '2026-12-31');
    setDate('To', '2026-12-01');
    await user.click(screen.getByRole('button', { name: 'Show invoices' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The start date must not be after the end date');
    expect(screen.getByLabelText('From')).toHaveAttribute('aria-invalid', 'true');
    expect(list).toHaveBeenCalledTimes(1);
    setDate('To', '2026-12-31');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says when there are no invoices between the dates', async () => {
    const user = userEvent.setup();
    render(<InvoicesPage />);
    await screen.findByText('INV-000031');
    list.mockResolvedValueOnce({ invoices: [] });
    setDate('To', '2026-01-01');
    await user.click(screen.getByRole('button', { name: 'Show invoices' }));
    expect(await screen.findByText('There are no invoices between these dates.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Print all' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save all as PDF' })).not.toBeInTheDocument();
  });

  it('shows the API error and tries again', async () => {
    const user = userEvent.setup();
    list.mockRejectedValueOnce(new Error('You do not have access to this'));
    render(<InvoicesPage />);
    expect(await screen.findByText('You do not have access to this')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('INV-000031')).toBeInTheDocument();
  });

  it('opens one invoice, and shows the reason when it cannot', async () => {
    const user = userEvent.setup();
    render(<InvoicesPage />);
    const open = await screen.findByRole('button', { name: 'Open INV-000031' });
    await user.click(open);
    expect(openInvoicePdf).toHaveBeenCalledWith(invoices[0]);
    openInvoicePdf.mockRejectedValueOnce(new Error('Invoice not found'));
    await user.click(open);
    expect(await screen.findByRole('alert')).toHaveTextContent('INV-000031: Invoice not found');
    expect(open).toBeEnabled();
  });

  it('prints the list', async () => {
    const user = userEvent.setup();
    const print = vi.fn();
    vi.stubGlobal('print', print);
    render(<InvoicesPage />);
    await user.click(await screen.findByRole('button', { name: 'Print all' }));
    expect(print).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('saves the invoices of the list one by one', async () => {
    const user = userEvent.setup();
    let finishFirst;
    downloadInvoicePdf.mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)));
    render(<InvoicesPage />);
    await user.click(await screen.findByRole('button', { name: 'Save all as PDF' }));
    expect(screen.getByRole('button', { name: 'Saving 1 of 2…' })).toBeDisabled();
    expect(downloadInvoicePdf).toHaveBeenCalledTimes(1);
    finishFirst();
    expect(await screen.findByRole('button', { name: 'Save all as PDF' })).toBeEnabled();
    expect(downloadInvoicePdf.mock.calls.map(([invoice]) => invoice.id)).toEqual([12, 9]);
  });

  it('stops saving at the first error and says how many were saved', async () => {
    const user = userEvent.setup();
    downloadInvoicePdf.mockResolvedValueOnce().mockRejectedValueOnce(new Error('Invoice not found'));
    render(<InvoicesPage />);
    await user.click(await screen.findByRole('button', { name: 'Save all as PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Saved 1 of 2. INV-000027: Invoice not found');
  });

  it.each(['PRODUCT_MANAGER', 'SALES_MANAGER'])('is the /admin/invoices page of the %s', async (role) => {
    useAuth.mockReturnValue({ user: { id: 1, name: 'Staff', role } });
    render(
      <MemoryRouter initialEntries={['/admin/invoices']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { name: 'All invoices' })).toBeInTheDocument();
    expect(await screen.findByText('INV-000031')).toBeInTheDocument();
  });
});

describe('adminInvoicesApi', () => {
  it('sends only the dates that are filled in', async () => {
    list.mockRestore();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ invoices: [] }),
      text: () => Promise.resolve('{"invoices":[]}'),
    });
    vi.stubGlobal('fetch', fetchMock);
    await adminInvoicesApi.list();
    await adminInvoicesApi.list({ from: '2026-12-01', to: '' });
    await adminInvoicesApi.list({ from: '2026-12-01', to: '2026-12-31' });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/admin/invoices',
      '/api/admin/invoices?from=2026-12-01',
      '/api/admin/invoices?from=2026-12-01&to=2026-12-31',
    ]);
    vi.unstubAllGlobals();
  });
});
