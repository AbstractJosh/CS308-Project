// The only place that calls fetch. Every request goes to /api (Vite forwards it to port 4000).
// Usage: const { products } = await api('/products?category=coffee', { auth: false });
//        await api('/cart/items', { method: 'POST', body: { productId, quantity } });
// SCRUM-169: a FormData body is sent as it is (file upload), headers adds request headers and
// blob: true answers the file itself instead of JSON.

const TOKEN_KEY = 'crema_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

// SCRUM-166 (Ulukan): who to tell when the server refuses the saved token (expired or wrong).
// AuthContext sets it, logs the user out and opens the login page. null: nobody is listening.
let loginExpiredHandler = null;
export const onLoginExpired = (handler) => {
  loginExpiredHandler = handler;
};
const LOGIN_EXPIRED = 'Your session ended. Please log in again.';

// The same words for both "server down" cases: fetch failed, or a 5xx with no error text.
const SERVER_DOWN = 'Cannot reach the server right now. Please try again in a moment.';

export async function api(path, { method = 'GET', body, auth = true, headers: extraHeaders, blob = false } = {}) {
  const headers = { ...extraHeaders };
  const isForm = body instanceof FormData;
  // For a form the browser sets the Content-Type itself, with the form's boundary.
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const token = auth ? tokenStore.get() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined || isForm ? body : JSON.stringify(body),
    });
  } catch {
    const err = new Error(SERVER_DOWN);
    err.status = 0;
    throw err;
  }

  if (blob && res.ok) return res.blob();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Our API always sends { error }. No error text means the request never reached our
    // backend (it is down, or the dev proxy failed), so say that instead of a bare status code.
    const fallback =
      res.status >= 500
        ? SERVER_DOWN
        : `Something went wrong (${res.status}). Please try again.`;
    // A 401 without a token is something else, for example a wrong password on the login form.
    const expired = res.status === 401 && Boolean(token);
    // A late answer about an old token must not log out someone who logged in again meanwhile.
    if (expired && token === tokenStore.get()) loginExpiredHandler?.();
    const err = new Error(expired ? LOGIN_EXPIRED : data.error || fallback);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data;
}
