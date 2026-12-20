import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import LoginPage, { loginReason } from '../src/pages/LoginPage.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';

// SCRUM-163: the login page says why the user was asked to log in (?reason=).
function renderLogin(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe('login page reason (SCRUM-163)', () => {
  it.each([
    ['checkout', '%2Fcheckout', 'Please log in to continue to checkout.'],
    ['expired', '%2Forders', 'Your login has expired. Please log in again to continue.'],
    ['wishlist', '%2Fproducts%2F3', 'Please log in to save products to your wishlist.'],
    ['review', '%2Fproducts%2F3', 'Please log in to rate and review a product you bought.'],
  ])('shows the message for reason=%s', async (reason, redirect, message) => {
    renderLogin(`/login?redirect=${redirect}&reason=${reason}`);
    expect(await screen.findByRole('status')).toHaveTextContent(message);
  });

  it('shows a general message for a page that needs login but gives no reason', async () => {
    renderLogin('/login?redirect=%2Forders');
    expect(await screen.findByRole('status')).toHaveTextContent('Please log in to continue.');
  });

  it('shows no message when the user opened the login page themselves', async () => {
    renderLogin('/login');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('does not show text from an unknown reason in the address', () => {
    expect(loginReason('<b>hacked</b>', '/orders')).toBe('Please log in to continue.');
    expect(loginReason('toString', '/')).toBe('');
  });
});
