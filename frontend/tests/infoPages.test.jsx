import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import { tokenStore } from '../src/api/client.js';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';

// SCRUM-164: the help, about, terms and privacy pages, opened through the real routes.
// The chat socket never connects here; only its panel matters.
vi.mock('socket.io-client', () => ({ io: () => ({ on: () => {}, disconnect: () => {} }) }));

const fetchMock = vi.fn();
const reply = (status, body) => ({ ok: status < 400, status, json: () => Promise.resolve(body) });

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

const main = () => within(screen.getByRole('main'));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(reply(200, {}));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('help pages', () => {
  it.each([
    ['/help', 'Delivery', /In transit/],
    ['/help/returns', 'Returns and refunds', /within 30 days of the purchase/],
    ['/help/payment', 'Payment and invoices', /never save your full card number/],
  ])('%s opens "%s" with its chip marked as the current page', (path, title, fact) => {
    renderAt(path);
    expect(main().getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(main().getByText(fact)).toBeInTheDocument();
    const chips = within(main().getByRole('navigation', { name: 'Help topics' })).getAllByRole('link');
    expect(chips.map((chip) => chip.getAttribute('href'))).toEqual(['/help', '/help/returns', '/help/payment']);
    expect(chips.filter((chip) => chip.getAttribute('aria-current') === 'page').map((chip) => chip.textContent)).toEqual([title]);
  });

  it('switches the topic with a chip', async () => {
    const user = userEvent.setup();
    renderAt('/help');
    await user.click(main().getByRole('link', { name: 'Returns and refunds' }));
    expect(await main().findByRole('heading', { level: 1, name: 'Returns and refunds' })).toBeInTheDocument();
  });

  it('gives "Page not found" for a topic that does not exist', () => {
    renderAt('/help/nothing');
    expect(screen.getByText('This page got lost in the grinder.')).toBeInTheDocument();
  });

  it('opens the support chat from the box at the end', async () => {
    const user = userEvent.setup();
    renderAt('/help');
    expect(screen.queryByRole('region', { name: 'Support chat' })).not.toBeInTheDocument();
    await user.click(main().getByRole('button', { name: 'Chat with support' }));
    expect(screen.getByRole('region', { name: 'Support chat' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveFocus();
  });

  it('has no chat box for staff, who have no chat window', async () => {
    tokenStore.set('saved-token');
    fetchMock.mockResolvedValue(reply(200, { user: { id: 2, name: 'Demo User', role: 'PRODUCT_MANAGER' } }));
    renderAt('/help');
    expect(main().getByRole('heading', { level: 1, name: 'Delivery' })).toBeInTheDocument();
    await act(async () => {}); // the answer of GET /auth/me
    expect(main().queryByRole('button', { name: 'Chat with support' })).not.toBeInTheDocument();
  });
});

it('/about tells the story and From bean to cup', () => {
  renderAt('/about');
  expect(main().getByRole('heading', { level: 1, name: 'About us' })).toBeInTheDocument();
  expect(main().getByRole('heading', { name: 'From bean to cup' })).toBeInTheDocument();
});

it('/terms opens the terms', () => {
  renderAt('/terms');
  expect(main().getByRole('heading', { level: 1, name: 'Terms' })).toBeInTheDocument();
});

it('/privacy opens the privacy page', () => {
  renderAt('/privacy');
  expect(main().getByRole('heading', { level: 1, name: 'Privacy' })).toBeInTheDocument();
});
