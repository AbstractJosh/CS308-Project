// The only place that calls fetch. Every request goes to /api (Vite forwards it to port 4000).
// Usage: const { products } = await api('/products?category=coffee', { auth: false });
//        await api('/cart/items', { method: 'POST', body: { productId, quantity } });

const TOKEN_KEY = 'crema_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

// The same words for both "server down" cases: fetch failed, or a 5xx with no error text.
const SERVER_DOWN = 'Cannot reach the server right now. Please try again in a moment.';

export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = tokenStore.get();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error(SERVER_DOWN);
    err.status = 0;
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Our API always sends { error }. No error text means the request never reached our
    // backend (it is down, or the dev proxy failed), so say that instead of a bare status code.
    const fallback =
      res.status >= 500
        ? SERVER_DOWN
        : `Something went wrong (${res.status}). Please try again.`;
    const err = new Error(data.error || fallback);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data;
}
