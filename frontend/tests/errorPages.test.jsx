import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../src/App.jsx';
import { tokenStore } from '../src/api/client.js';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';

// SCRUM-165: 404, 403 and 500 share one layout. Only fetch is fake, so the real routes run.
const fetchMock = vi.fn();
const reply = (status, body) => ({ ok: status < 400, status, json: () => Promise.resolve(body) });

function Address() {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{`${pathname}${search}`}</p>;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <App />
          <Address />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

const meAnswers = (answer) =>
  fetchMock.mockImplementation((url) => Promise.resolve(url === '/api/auth/me' ? answer : reply(200, {})));

function logInAs(role) {
  tokenStore.set('saved-token');
  meAnswers(reply(200, { user: { id: 2, name: 'Demo User', role } }));
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(reply(200, {}));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('404 page', () => {
  it('shows the code and sends a guest back to the shop', () => {
    renderAt('/no-such-page');
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'This page got lost in the grinder.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the shop' })).toHaveAttribute('href', '/shop');
    expect(screen.queryByRole('link', { name: 'Go to your start page' })).not.toBeInTheDocument();
  });

  it.each([
    ['PRODUCT_MANAGER', '/admin/deliveries'],
    ['SALES_MANAGER', '/admin/pricing'],
    ['SUPPORT_AGENT', '/support'],
  ])('sends a %s to their own start page instead', async (role, start) => {
    logInAs(role);
    renderAt('/no-such-page');
    expect(await screen.findByRole('link', { name: 'Go to your start page' })).toHaveAttribute('href', start);
    expect(screen.queryByRole('link', { name: 'Back to the shop' })).not.toBeInTheDocument();
  });
});

describe('403 page', () => {
  it('lets a customer log in with another account and come back to the page', async () => {
    const user = userEvent.setup();
    logInAs('CUSTOMER');
    renderAt('/admin/deliveries');
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(screen.getByText('403')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the shop' })).toHaveAttribute('href', '/shop');

    await user.click(screen.getByRole('button', { name: 'Log in with another account' }));
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByTestId('address')).toHaveTextContent('/login?redirect=%2Fadmin%2Fdeliveries');
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it("sends a manager on the other manager's page to their own start page", async () => {
    logInAs('SALES_MANAGER');
    renderAt('/admin/stock');
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to your start page' })).toHaveAttribute('href', '/admin/pricing');
  });
});

describe('500 page', () => {
  it('shows the error when the server is down, and Try again opens the page', async () => {
    const user = userEvent.setup();
    tokenStore.set('saved-token');
    meAnswers(reply(500, {}));
    renderAt('/profile');
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
    expect(screen.getByText('500')).toBeInTheDocument();
    expect(screen.getByText('Cannot reach the server right now. Please try again in a moment.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the shop' })).toBeInTheDocument();

    logInAs('CUSTOMER');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: /Demo User|profile/i })).toBeInTheDocument();
    expect(screen.queryByText('500')).not.toBeInTheDocument();
  });
});
