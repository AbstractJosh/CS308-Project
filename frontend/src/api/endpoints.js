import { api } from './client.js';

// One object per area with the API calls the pages use, built on api() from client.js.
// Example: export const productsApi = { list: (slug) => api(`/products?category=${slug}`, { auth: false }) };
// Shared file: only ADD your object inside your own area's block.
// Never rewrite, reorder or delete other people's lines.

export const healthApi = {
  check: () => api('/health', { auth: false }),
};

// ===== AUTH: authApi (Ulukan) =====
export const authApi = {
  register: (form) => api('/auth/register', { method: 'POST', body: form, auth: false }),
  login: (credentials) => api('/auth/login', { method: 'POST', body: credentials, auth: false }),
  me: () => api('/auth/me'),
};

// ===== CATALOG: productsApi, categoriesApi (Luis, Sidar) =====
// SCRUM-13: productsApi.list() -> { products }, productsApi.list('coffee') -> one category,
// productsApi.get(id) -> { product }, categoriesApi.list() -> { categories }.
export const productsApi = {
  list: (category) =>
    api(category ? `/products?category=${encodeURIComponent(category)}` : '/products', { auth: false }),
  get: (id) => api(`/products/${encodeURIComponent(id)}`, { auth: false }),
  browse: (filters = {}) => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
    return api(query ? `/products?${query}` : '/products', { auth: false });
  },
};

export const categoriesApi = {
  list: () => api('/categories', { auth: false }),
};

// ===== CART: cartApi (Luis, Sezin) =====
// SCRUM-71 (Neslihan): Luis's cart routes (SCRUM-33, docs/API.md). Every call answers { cart }.
export const cartApi = {
  get: () => api('/cart'),
  addItem: (productId, quantity) => api('/cart/items', { method: 'POST', body: { productId, quantity } }),
  updateItem: (productId, quantity) =>
    api(`/cart/items/${encodeURIComponent(productId)}`, { method: 'PATCH', body: { quantity } }),
  removeItem: (productId) => api(`/cart/items/${encodeURIComponent(productId)}`, { method: 'DELETE' }),
  merge: (items) => api('/cart/merge', { method: 'POST', body: { items } }),
};

// ===== ORDERS: ordersApi, checkoutApi (Luis, Ulukan, Sidar) =====
export const ordersApi = {
  list: () => api('/orders'),
  get: (id) => api(`/orders/${encodeURIComponent(id)}`),
  // SCRUM-82 (Ulukan): POST /orders/:id/cancel (SCRUM-81). Answers { order } with status CANCELLED.
  cancel: (id) => api(`/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
};

// SCRUM-54 (Sezin): Luis's POST /checkout (SCRUM-59, docs/API.md). body: { deliveryAddress, card }.
// Answers 201 { order, invoice: { id, invoiceNumber }, emailSent }.
export const checkoutApi = {
  create: (body) => api('/checkout', { method: 'POST', body }),
};

// ===== ADMIN: adminApi (Neslihan, Murat, Sidar) =====
// SCRUM-57 (Neslihan): delivery list for the product manager. completed: true, false or undefined (all).
export const adminApi = {
  deliveries: (completed) =>
    api(completed === undefined ? '/admin/deliveries' : `/admin/deliveries?completed=${completed}`),
  // SCRUM-60 (Neslihan): move an order forward. status: 'IN_TRANSIT' or 'DELIVERED'.
  updateOrderStatus: (orderId, status) =>
    api(`/admin/orders/${orderId}/status`, { method: 'PATCH', body: { status } }),
};

// SCRUM-83 (Ulukan): Murat's product manager routes (SCRUM-77, docs/API.md) for Sidar's products
// and stock pages. Same calls as fakeAdminProductsApi in pages/admin/ProductsPage.fakeData.js.
export const adminProductsApi = {
  list: () => api('/admin/products'),
  categories: () => categoriesApi.list(),
  create: (body) => api('/admin/products', { method: 'POST', body }),
  update: (id, body) => api(`/admin/products/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  remove: (id) => api(`/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  setStock: (id, quantityInStock) =>
    api(`/admin/products/${encodeURIComponent(id)}/stock`, { method: 'PATCH', body: { quantityInStock } }),
};

// SCRUM-139 (Neslihan): Murat's category routes (SCRUM-77, SCRUM-154, docs/API.md) for the Categories page.
// The list comes from the public GET /categories (with productCount); these three change it.
// create body: { name, section, description? } -> 201 { category }. setSection -> 200 { category }. remove -> 204.
export const adminCategoriesApi = {
  list: () => categoriesApi.list(),
  create: (body) => api('/admin/categories', { method: 'POST', body }),
  setSection: (id, section) =>
    api(`/admin/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body: { section } }),
  remove: (id) => api(`/admin/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

// SCRUM-83 (Ulukan): Luis's comment approval routes (SCRUM-73) for Sidar's comments page.
// status: 'PENDING', 'APPROVED', 'REJECTED' or undefined (every comment).
export const adminCommentsApi = {
  list: (status) => api(status ? `/admin/comments?status=${status}` : '/admin/comments'),
  decide: (id, status) => api(`/admin/comments/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
};

export const adminPricingApi = {
  list: () => adminProductsApi.list(),
  setDiscount: (id, discountPercent) =>
    api(`/admin/products/${encodeURIComponent(id)}/price`, { method: 'PATCH', body: { discountPercent } }),
  setListPrice: (id, listPrice) =>
    api(`/admin/products/${encodeURIComponent(id)}/price`, { method: 'PATCH', body: { listPrice } }),
};

export const adminInvoicesApi = {
  list: ({ from, to } = {}) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const query = params.toString();
    return api(`/admin/invoices${query ? `?${query}` : ''}`);
  },
};

export const adminReportsApi = {
  profit: ({ from, to }) => api(`/admin/reports/profit?${new URLSearchParams({ from, to })}`),
};

// ===== WISHLIST: wishlistApi (Ulukan's API, Sezin's pages) =====
// SCRUM-86 (Sezin): Ulukan's wishlist routes (SCRUM-80, docs/API.md). Customers only (staff get 403).
// Every call answers the whole wishlist: { products } (Product objects, oldest first).
export const wishlistApi = {
  list: () => api('/wishlist'),
  add: (productId) => api('/wishlist', { method: 'POST', body: { productId } }),
  remove: (productId) => api(`/wishlist/${encodeURIComponent(productId)}`, { method: 'DELETE' }),
};

// ===== REVIEWS: reviewsApi (Luis's API, Sezin's product page) =====
// SCRUM-87 (Sezin): Luis's review routes (SCRUM-72, 73, docs/API.md).
// get: anyone; the token is sent when there is one, so myReview is filled for a logged-in viewer.
// create: customers with the product in a DELIVERED order; body { rating, comment? }.
export const reviewsApi = {
  list: (productId) => api(`/products/${encodeURIComponent(productId)}/reviews`),
  create: (productId, body) =>
    api(`/products/${encodeURIComponent(productId)}/reviews`, { method: 'POST', body }),
};

// ===== REFUNDS: refundsApi (Luis's API, Sezin's refunds page) =====
// SCRUM-127 (Sezin): Luis's customer refund routes (SCRUM-116, docs/API.md). Customers only (staff get 403).
// list: GET /refunds -> { refunds }, newest first. create: POST /refunds { orderItemId, quantity? } -> 201 { refund }.
export const refundsApi = {
  list: () => api('/refunds'),
  create: (body) => api('/refunds', { method: 'POST', body }),
};

// SCRUM-168 (Sezin): Luis's refund routes for the sales manager (SCRUM-117, docs/API.md).
// list: status 'PENDING', 'APPROVED', 'REJECTED' or undefined (every request) -> { refunds }, newest first.
// decide: status 'APPROVED' or 'REJECTED' -> { refund, emailSent }. The decision is final.
export const adminRefundsApi = {
  list: (status) => api(status ? `/admin/refunds?status=${status}` : '/admin/refunds'),
  decide: (id, status) => api(`/admin/refunds/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
};

// ===== CHAT: chatApi (Ulukan) =====
// SCRUM-169: files in the live chat (docs/API.md "Files in the chat"); messages go over Socket.IO.
// guestToken: only for a guest's own chat. sendFile -> 201 { message }, openFile -> the file (Blob).
const asGuest = (guestToken) => (guestToken ? { 'X-Guest-Token': guestToken } : {});
export const chatApi = {
  sendFile: (conversationId, file, text, guestToken) => {
    const form = new FormData();
    form.append('body', text);
    form.append('file', file);
    return api(`/chat/attachments?conversationId=${encodeURIComponent(conversationId)}`, {
      method: 'POST',
      body: form,
      headers: asGuest(guestToken),
    });
  },
  openFile: (id, guestToken) =>
    api(`/chat/attachments/${encodeURIComponent(id)}`, { headers: asGuest(guestToken), blob: true }),
};
