import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import { tokenStore } from '../src/api/client.js';

// SCRUM-168 (req 16): the sales manager approves or rejects refunds on /admin/refunds.
// Only fetch is fake: the fake server below keeps the requests, so the real App, routes,
// role check and endpoints run.
const reply = (status, body) => ({ ok: status < 400, status, json: () => Promise.resolve(body) });
const fetchMock = vi.fn();
let refunds;
let emailSent;
let failNext; // { method, reply } or { method, offline: true }: answers the next such refunds call
let hold; // a promise the refunds calls wait for, so a test can look at the loading state

const first = {
  id: 7,
  orderId: 101,
  orderItemId: 11,
  productId: 40,
  productName: 'Zassenhaus Manaos Hand Grinder',
  quantity: 2,
  amount: 8398,
  status: 'PENDING',
  createdAt: '2026-12-20T10:00:00.000Z',
  decidedAt: null,
  customerName: 'Demo Customer',
  customerEmail: 'customer@crema.com',
};
const second = { ...first, id: 6, orderId: 99, productName: 'Bialetti Moka Express', quantity: 1, amount: 1299 };
const rejected = { ...first, id: 5, productName: 'Fellow Stagg Kettle', status: 'REJECTED', decidedAt: '2026-12-21T10:00:00.000Z' };

function fakeServer(role) {
  return async (url, { method = 'GET', body } = {}) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    if (pathname === '/api/auth/me') return reply(200, { user: { id: 2, name: 'Staff', email: 's@crema.com', role } });
    if (!pathname.startsWith('/api/admin/refunds')) return reply(200, {});
    await hold;
    if (failNext?.method === method) {
      const { offline, reply: answer } = failNext;
      failNext = null;
      if (offline) throw new TypeError('Failed to fetch');
      return answer;
    }
    if (method === 'GET') {
      const status = searchParams.get('status');
      return reply(200, { refunds: refunds.filter((r) => !status || r.status === status) });
    }
    const id = Number(pathname.split('/').pop());
    const { status } = JSON.parse(body);
    refunds = refunds.map((r) => (r.id === id ? { ...r, status, decidedAt: '2026-12-31T10:00:00.000Z' } : r));
    return reply(200, { refund: refunds.find((r) => r.id === id), emailSent: status === 'APPROVED' && emailSent });
  };
}

function renderPage(role = 'SALES_MANAGER') {
  fetchMock.mockImplementation(fakeServer(role));
  tokenStore.set('test-token');
  return render(
    <MemoryRouter initialEntries={['/admin/refunds']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

const refundCalls = (method) =>
  fetchMock.mock.calls.filter(([url, options]) => String(url).includes('/admin/refunds') && (options?.method ?? 'GET') === method);
const button = (name) => screen.getByRole('button', { name });
const approve = (id) => screen.findByRole('button', { name: `Approve refund request #${id}` });

beforeEach(() => {
  refunds = [first, second, rejected];
  emailSent = true;
  failNext = null;
  hold = undefined;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe('admin refunds page (SCRUM-168)', () => {
  it('lists the pending requests in the order of the API, with every detail', async () => {
    renderPage();
    await approve(7);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    for (const text of ['#7', 'Order #101', 'Demo Customer', 'customer@crema.com', first.productName, '2', /8[.,]398/, /20 Dec 2026/]) {
      expect(rows[0]).toHaveTextContent(text);
    }
    expect(rows[1]).toHaveTextContent('#6');
  });

  it('filters by status, and shows no decision buttons on decided requests', async () => {
    const user = userEvent.setup();
    renderPage();
    await approve(7);
    await user.click(button('Rejected'));
    expect(await screen.findByText(rejected.productName)).toBeInTheDocument();
    expect(screen.queryByText(first.productName)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Approve|Reject) refund/ })).not.toBeInTheDocument();

    await user.click(button('Approved'));
    expect(await screen.findByText('No refunds have been approved yet.')).toBeInTheDocument();
  });

  it('asks before approving, then says that the customer got the email', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await approve(7));
    expect(refundCalls('PATCH')).toHaveLength(0);
    const confirm = screen.getByRole('group', { name: 'Confirm refund request #7' });
    expect(confirm).toHaveTextContent('This is final.');

    await user.click(within(confirm).getByRole('button', { name: 'Yes, approve' }));
    expect(await screen.findByText(/request #7 was approved.*got an email at customer@crema.com/)).toBeInTheDocument();
    const [[url, options]] = refundCalls('PATCH');
    expect(url).toMatch(/\/admin\/refunds\/7$/);
    expect(JSON.parse(options.body)).toEqual({ status: 'APPROVED' });
    await approve(6);
    expect(screen.queryByText(first.productName)).not.toBeInTheDocument(); // no longer pending
  });

  it('says that the email failed when emailSent is false', async () => {
    emailSent = false;
    const user = userEvent.setup();
    renderPage();
    await user.click(await approve(7));
    await user.click(button('Yes, approve'));
    expect(await screen.findByText(/was approved.*email to customer@crema.com could not be sent/)).toBeInTheDocument();
  });

  it('rejects after the confirm step, without saying that an email failed', async () => {
    const user = userEvent.setup();
    renderPage();
    await approve(7);
    await user.click(button('Reject refund request #7'));
    await user.click(button('Yes, reject'));
    expect(await screen.findByText(/request #7 was rejected/)).toBeInTheDocument();
    expect(screen.queryByText(/could not be sent/)).not.toBeInTheDocument();
    expect(JSON.parse(refundCalls('PATCH')[0][1].body)).toEqual({ status: 'REJECTED' });
  });

  it('sends nothing when the confirm step is cancelled', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await approve(7));
    await user.click(button('Cancel'));
    expect(await approve(7)).toBeInTheDocument();
    expect(refundCalls('PATCH')).toHaveLength(0);
  });

  it('shows the reason and loads the list again when another manager decided first', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await approve(7));
    refunds = [{ ...first, status: 'APPROVED' }, second];
    failNext = { method: 'PATCH', reply: reply(400, { error: 'This refund request is already APPROVED' }) };
    await user.click(button('Yes, approve'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Refund request #7: This refund request is already APPROVED');
    await approve(6);
    expect(screen.queryByText(first.productName)).not.toBeInTheDocument();
  });

  it('keeps the confirm step open when the server cannot be reached', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await approve(7));
    failNext = { method: 'PATCH', offline: true };
    await user.click(button('Yes, approve'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Refund request #7');
    await user.click(button('Yes, approve'));
    expect(await screen.findByText(/request #7 was approved/)).toBeInTheDocument();
  });

  it('shows loading, then the error, and loads again on Try again', async () => {
    failNext = { method: 'GET', reply: reply(500, {}) };
    let answer;
    hold = new Promise((resolve) => {
      answer = resolve;
    });
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('Loading refund requests…')).toBeInTheDocument();
    answer();
    expect(await screen.findByRole('heading', { name: 'Could not load the refund requests' })).toBeInTheDocument();
    await user.click(button('Try again'));
    expect(await approve(7)).toBeInTheDocument();
  });

  it.each(['PRODUCT_MANAGER', 'SUPPORT_AGENT', 'CUSTOMER'])('does not open for a %s', async (role) => {
    renderPage(role);
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(refundCalls('GET')).toHaveLength(0);
  });
});
