import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import FormField from '../components/FormField.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { safeRedirect, serverErrors, validateLogin } from '../utils/authForm.js';
import { pageAfterLogin } from '../utils/roleHome.js';
import './AuthPage.css';

// Login page, route /login (handbook 9.8). Owner: Sezin (SCRUM-20).
// /login?redirect=/checkout&reason=checkout sends the user back after logging in (handbook 7.3).
// SCRUM-163: ?reason says why the user was sent here, so the page can tell them.
const REASONS = {
  checkout: 'Please log in to continue to checkout.',
  expired: 'Your login has expired. Please log in again to continue.',
  wishlist: 'Please log in to save products to your wishlist.',
  review: 'Please log in to rate and review a product you bought.',
};

// The message for ?reason; a page that sent the user here without a known reason gets a general one.
export function loginReason(reason, redirect) {
  if (Object.hasOwn(REASONS, reason)) return REASONS[reason];
  return redirect === '/' ? '' : 'Please log in to continue.';
}

export default function LoginPage() {
  const { user, login } = useAuth();
  const { notify } = useToast();
  const [params] = useSearchParams();
  const redirect = safeRedirect(params.get('redirect'));
  const notice = loginReason(params.get('reason'), redirect);

  const [form, setForm] = useState({ email: '', password: '' });
  const [submitted, setSubmitted] = useState(false);
  const [apiErrors, setApiErrors] = useState({ fields: {}, form: '' });
  const [sending, setSending] = useState(false);

  // Logged in (also right after a successful login): go where the user wanted to be,
  // or to the home page of their role (SCRUM-150).
  if (user) return <Navigate to={pageAfterLogin(user.role, redirect)} replace />;

  // Mistakes show only after the first try, then update while the user types.
  const errors = { ...(submitted ? validateLogin(form) : {}), ...apiErrors.fields };

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    // The server's message for this field is about the old value, so remove it. (Removing the
    // key matters: an "undefined" left behind would hide this field's own form error.)
    setApiErrors(({ fields: { [name]: _old, ...otherFields } }) => ({ fields: otherFields, form: '' }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validateLogin(form)).length > 0) return;

    setSending(true);
    try {
      await login(form.email.trim(), form.password);
      notify('Welcome back! You are logged in.');
    } catch (err) {
      setApiErrors(serverErrors(err));
      setSending(false);
    }
  }

  // Keep ?redirect when the user switches to the register page.
  const registerLink = redirect === '/' ? '/register' : `/register?redirect=${encodeURIComponent(redirect)}`;

  return (
    <section className="auth-page">
      <div className="container auth-layout">
        <div className="card auth-card">
          <h1 className="auth-title">Log in</h1>
          {notice ? (
            <p className="auth-lead" role="status">
              {notice}
            </p>
          ) : (
            <p className="auth-lead">See your orders, invoices and wishlist. Your cart comes with you.</p>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <FormField
              id="email"
              label="Email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={handleChange}
              error={errors.email}
            />
            <FormField
              id="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              value={form.password}
              onChange={handleChange}
              error={errors.password}
            />

            {apiErrors.form && (
              <p className="field-error auth-form-error" role="alert">
                {apiErrors.form}
              </p>
            )}

            <button type="submit" className="btn btn-primary auth-submit" disabled={sending}>
              {sending ? 'Logging in…' : 'Log in'}
            </button>
          </form>

          <p className="auth-switch muted">
            New to Crema &amp; Co.?{' '}
            <Link to={registerLink} className="text-link">
              Create an account
            </Link>
          </p>
        </div>

        <div className="auth-photo" aria-hidden="true">
          <img src="/videos/home/milk-pour.jpg" alt="" />
        </div>
      </div>
    </section>
  );
}
