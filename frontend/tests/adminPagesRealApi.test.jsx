import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import ProductsPage from '../src/pages/admin/ProductsPage.jsx';
import StockPage from '../src/pages/admin/StockPage.jsx';
import CommentsPage from '../src/pages/admin/CommentsPage.jsx';
import { tokenStore } from '../src/api/client.js';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';

// These tests type into long forms, which takes over 5 seconds on a busy computer.
vi.setConfig({ testTimeout: 20000 });

const CATEGORIES = [
  { id: 1, name: 'Espresso Machines', slug: 'espresso-machines', description: 'Machines', productCount: 1 },
  { id: 3, name: 'Grinders', slug: 'grinders', description: 'Grinders', productCount: 1 },
];

function adminProduct(fields) {
  const category = CATEGORIES.find((item) => item.id === fields.categoryId);
  return {
    description: 'A product of the shop.',
    cost: null,
    warrantyStatus: '2 years manufacturer warranty',
    distributor: 'Official distributor',
    imageCount: 1,
    popularity: 0,
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-20T10:00:00.000Z',
    averageRating: 0,
    ratingCount: 0,
    ...fields,
    inStock: fields.quantityInStock > 0,
    category: { id: category.id, name: category.name, slug: category.slug },
  };
}

const BAMBINO = adminProduct({
  id: 4,
  name: 'Sage The Bambino Plus',
  model: 'SES500 BSS',
  serialNumber: 'CRM-EM-1005',
  categoryId: 1,
  price: 49999,
  cost: 30000,
  quantityInStock: 12,
});

const ENCORE = adminProduct({
  id: 7,
  name: 'Baratza Encore',
  model: 'ESP',
  serialNumber: 'CRM-GR-4002',
  categoryId: 3,
  price: 8999,
  quantityInStock: 3,
});

function review(fields) {
  return {
    productId: 4,
    productName: 'Sage The Bambino Plus',
    rating: 5,
    createdAt: '2026-11-18T09:30:00.000Z',
    ...fields,
  };
}

const PENDING_ONE = review({ id: 21, customerName: 'Ayse Kaya', comment: 'Heats up very fast.', status: 'PENDING' });
const PENDING_TWO = review({
  id: 20,
  productId: 7,
  productName: 'Baratza Encore',
  customerName: 'Can Demir',
  rating: 3,
  comment: 'A bit loud.',
  status: 'PENDING',
});
const APPROVED_ONE = review({ id: 18, customerName: 'Elif Su', rating: 4, comment: 'Good value.', status: 'APPROVED' });

function reply(status, body) {
  const noBody = () => Promise.reject(new SyntaxError('Unexpected end of JSON input'));
  return {
    ok: status >= 200 && status < 300,
    status,
    json: body === undefined ? noBody : () => Promise.resolve(body),
  };
}

function startServer(routes) {
  const calls = [];
  const fetchMock = vi.fn(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({
      method,
      url,
      headers: options.headers ?? {},
      body: options.body === undefined ? undefined : JSON.parse(options.body),
    });
    const answer = routes[`${method} ${url}`];
    if (!answer) return reply(404, { error: `No route for ${method} ${url}` });
    if (!Array.isArray(answer)) return answer;
    return answer.length > 1 ? answer.shift() : answer[0];
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

function callsTo(calls, method, url) {
  return calls.filter((call) => call.method === method && call.url === url);
}

function renderPage(Page) {
  return render(
    <ToastProvider>
      <Page />
    </ToastProvider>
  );
}

async function rowOf(name) {
  return (await screen.findByText(name)).closest('tr');
}

async function fillProduct(user, form, price) {
  await user.type(within(form).getByLabelText('Name'), 'Fellow Opus Grinder');
  await user.type(within(form).getByLabelText('Model'), 'OPUS-BLK');
  await user.type(within(form).getByLabelText('Serial number'), 'CRM-GR-4010');
  await user.selectOptions(within(form).getByLabelText('Category'), 'Grinders');
  await user.type(within(form).getByLabelText('Price (TRY)'), price);
  await user.type(within(form).getByLabelText('Stock'), '6');
  await user.type(within(form).getByLabelText('Warranty'), '1 year warranty');
  await user.type(within(form).getByLabelText('Distributor'), 'Fellow distributor');
  await user.type(within(form).getByLabelText('Description'), 'Conical burr grinder.');
}

const productRoutes = () => ({
  'GET /api/admin/products': reply(200, { products: [BAMBINO, ENCORE] }),
  'GET /api/categories': reply(200, { categories: CATEGORIES }),
});

afterEach(() => vi.unstubAllGlobals());

describe('Admin ProductsPage against the API', () => {
  it('loads the products and categories and sends the saved token on the admin call', async () => {
    tokenStore.set('pm-token');
    const calls = startServer(productRoutes());
    renderPage(ProductsPage);

    const row = await rowOf('Sage The Bambino Plus');
    for (const text of ['SES500 BSS', 'CRM-EM-1005', 'Espresso Machines', '₺49,999.00', '12']) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText('2 PRODUCTS')).toBeInTheDocument();

    const [list] = callsTo(calls, 'GET', '/api/admin/products');
    expect(list.headers.Authorization).toBe('Bearer pm-token');
    expect(callsTo(calls, 'GET', '/api/categories')).toHaveLength(1);
  });

  it('posts the form as JSON and shows the product the server answers with', async () => {
    tokenStore.set('pm-token');
    const saved = adminProduct({
      id: 12,
      name: 'Fellow Opus Grinder',
      model: 'OPUS-BLK',
      serialNumber: 'CRM-GR-4010',
      categoryId: 3,
      price: 9499.5,
      quantityInStock: 6,
    });
    const calls = startServer({ ...productRoutes(), 'POST /api/admin/products': reply(201, { product: saved }) });
    const user = userEvent.setup();
    renderPage(ProductsPage);

    await user.click(await screen.findByRole('button', { name: 'Add product' }));
    const form = screen.getByRole('form', { name: 'Add product' });
    await fillProduct(user, form, '9499.5');
    await user.click(within(form).getByRole('button', { name: 'Save product' }));

    const row = await rowOf('Fellow Opus Grinder');
    expect(within(row).getByText('Grinders')).toBeInTheDocument();
    expect(within(row).getByText('₺9,499.50')).toBeInTheDocument();
    expect(screen.getByText('3 PRODUCTS')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Add product' })).not.toBeInTheDocument();

    const [post] = callsTo(calls, 'POST', '/api/admin/products');
    expect(post.headers['Content-Type']).toBe('application/json');
    expect(post.headers.Authorization).toBe('Bearer pm-token');
    expect(post.body).toStrictEqual({
      name: 'Fellow Opus Grinder',
      model: 'OPUS-BLK',
      serialNumber: 'CRM-GR-4010',
      description: 'Conical burr grinder.',
      categoryId: 3,
      price: 9499.5,
      cost: null,
      quantityInStock: 6,
      warrantyStatus: '1 year warranty',
      distributor: 'Fellow distributor',
    });
  });

  it('keeps the form open with the message of a 409 answer', async () => {
    startServer({
      ...productRoutes(),
      'POST /api/admin/products': reply(409, { error: 'A product with this serial number already exists' }),
    });
    const user = userEvent.setup();
    renderPage(ProductsPage);

    await user.click(await screen.findByRole('button', { name: 'Add product' }));
    const form = screen.getByRole('form', { name: 'Add product' });
    await fillProduct(user, form, '9499');
    await user.click(within(form).getByRole('button', { name: 'Save product' }));

    const alert = await within(form).findByRole('alert');
    expect(alert).toHaveTextContent('A product with this serial number already exists');
    expect(screen.getByRole('form', { name: 'Add product' })).toBeInTheDocument();
    expect(screen.getByText('2 PRODUCTS')).toBeInTheDocument();
  });

  it('shows the error of a 400 answer with details in the form', async () => {
    const message = 'Price must have at most 2 decimals';
    startServer({
      ...productRoutes(),
      'POST /api/admin/products': reply(400, { error: message, details: [{ field: 'price', message }] }),
    });
    const user = userEvent.setup();
    renderPage(ProductsPage);

    await user.click(await screen.findByRole('button', { name: 'Add product' }));
    const form = screen.getByRole('form', { name: 'Add product' });
    await fillProduct(user, form, '9499.555');
    await user.click(within(form).getByRole('button', { name: 'Save product' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent(message);
    expect(within(form).getByLabelText('Price (TRY)')).toHaveValue('9499.555');
    expect(screen.queryByText('Fellow Opus Grinder')).not.toBeInTheDocument();
  });

  it('removes a product when the server answers 204 with no body', async () => {
    const calls = startServer({ ...productRoutes(), 'DELETE /api/admin/products/7': reply(204) });
    const user = userEvent.setup();
    renderPage(ProductsPage);

    await user.click(await screen.findByRole('button', { name: 'Remove Baratza Encore' }));
    await user.click(screen.getByRole('button', { name: 'Yes, remove' }));

    expect(await screen.findByRole('status')).toHaveTextContent('"Baratza Encore" removed');
    expect(screen.queryByText('Baratza Encore')).not.toBeInTheDocument();
    expect(screen.getByText('1 PRODUCT')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const [remove] = callsTo(calls, 'DELETE', '/api/admin/products/7');
    expect(remove.body).toBeUndefined();
    expect(remove.headers['Content-Type']).toBeUndefined();
  });

  it('keeps the row and shows the message when the server cannot find the product', async () => {
    startServer({ ...productRoutes(), 'DELETE /api/admin/products/7': reply(404, { error: 'Product not found' }) });
    const user = userEvent.setup();
    renderPage(ProductsPage);

    await user.click(await screen.findByRole('button', { name: 'Remove Baratza Encore' }));
    await user.click(screen.getByRole('button', { name: 'Yes, remove' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Product not found');
    expect(screen.getByText('Baratza Encore')).toBeInTheDocument();
    expect(screen.getByText('2 PRODUCTS')).toBeInTheDocument();
  });
});

describe('Admin StockPage against the API', () => {
  it('patches the new stock as a number and shows the stock of the saved product', async () => {
    const saved = { ...ENCORE, quantityInStock: 20, inStock: true, updatedAt: '2026-11-21T10:00:00.000Z' };
    const calls = startServer({
      'GET /api/admin/products': reply(200, { products: [BAMBINO, ENCORE] }),
      'PATCH /api/admin/products/7/stock': reply(200, { product: saved }),
    });
    const user = userEvent.setup();
    renderPage(StockPage);

    const input = await screen.findByLabelText('New stock for Baratza Encore');
    await user.clear(input);
    await user.type(input, '20');
    await user.click(screen.getByRole('button', { name: 'Save stock for Baratza Encore' }));

    const row = await rowOf('Baratza Encore');
    expect(await within(row).findByText('20 in stock')).toBeInTheDocument();
    expect(within(row).queryByText('Only 3 left')).not.toBeInTheDocument();

    const [patch] = callsTo(calls, 'PATCH', '/api/admin/products/7/stock');
    expect(patch.body).toStrictEqual({ quantityInStock: 20 });
    expect(patch.headers['Content-Type']).toBe('application/json');
  });

  it('shows the message of a 400 answer at the row and keeps the old stock text', async () => {
    const message = 'Stock must be at most 2147483647';
    startServer({
      'GET /api/admin/products': reply(200, { products: [BAMBINO, ENCORE] }),
      'PATCH /api/admin/products/7/stock': reply(400, {
        error: message,
        details: [{ field: 'quantityInStock', message }],
      }),
    });
    const user = userEvent.setup();
    renderPage(StockPage);

    const input = await screen.findByLabelText('New stock for Baratza Encore');
    await user.clear(input);
    await user.type(input, '9999999999');
    await user.click(screen.getByRole('button', { name: 'Save stock for Baratza Encore' }));

    const row = await rowOf('Baratza Encore');
    expect(await within(row).findByRole('alert')).toHaveTextContent(message);
    expect(within(row).getByText('Only 3 left')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(within(await rowOf('Sage The Bambino Plus')).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Admin CommentsPage against the API', () => {
  it('asks for the pending comments first and for every comment under All', async () => {
    const calls = startServer({
      'GET /api/admin/comments?status=PENDING': reply(200, { comments: [PENDING_ONE, PENDING_TWO] }),
      'GET /api/admin/comments': reply(200, { comments: [PENDING_ONE, PENDING_TWO, APPROVED_ONE] }),
    });
    const user = userEvent.setup();
    renderPage(CommentsPage);

    expect(await screen.findByText('Ayse Kaya')).toBeInTheDocument();
    expect(calls.map((call) => call.url)).toEqual(['/api/admin/comments?status=PENDING']);

    await user.click(screen.getByRole('button', { name: 'All' }));
    expect(await screen.findByText('Elif Su')).toBeInTheDocument();
    expect(calls.map((call) => call.url)).toEqual(['/api/admin/comments?status=PENDING', '/api/admin/comments']);
  });

  it('approves a comment and loads the list again with the same filter', async () => {
    const approved = { ...PENDING_ONE, status: 'APPROVED' };
    const calls = startServer({
      'GET /api/admin/comments?status=PENDING': [
        reply(200, { comments: [PENDING_ONE, PENDING_TWO] }),
        reply(200, { comments: [PENDING_TWO] }),
      ],
      'PATCH /api/admin/comments/21': reply(200, { comment: approved }),
    });
    const user = userEvent.setup();
    renderPage(CommentsPage);

    await user.click(await screen.findByRole('button', { name: 'Approve comment #21' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Comment approved');
    await screen.findByText('Can Demir');
    expect(screen.queryByText('Ayse Kaya')).not.toBeInTheDocument();

    const [patch] = callsTo(calls, 'PATCH', '/api/admin/comments/21');
    expect(patch.body).toStrictEqual({ status: 'APPROVED' });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /api/admin/comments?status=PENDING',
      'PATCH /api/admin/comments/21',
      'GET /api/admin/comments?status=PENDING',
    ]);
  });

  it('shows the message of a 403 answer and loads again with Try again', async () => {
    const calls = startServer({
      'GET /api/admin/comments?status=PENDING': [
        reply(403, { error: 'You do not have permission to do this' }),
        reply(200, { comments: [PENDING_ONE] }),
      ],
    });
    const user = userEvent.setup();
    renderPage(CommentsPage);

    expect(await screen.findByRole('heading', { name: 'Could not load the comments' })).toBeInTheDocument();
    expect(screen.getByText('You do not have permission to do this')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ayse Kaya')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Could not load the comments' })).not.toBeInTheDocument();
    expect(callsTo(calls, 'GET', '/api/admin/comments?status=PENDING')).toHaveLength(2);
  });
});

describe('admin pages in the app', () => {
  function renderApp(path) {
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

  it('opens the stock and comments pages for a product manager with their server data', async () => {
    tokenStore.set('pm-token');
    startServer({
      'GET /api/auth/me': reply(200, {
        user: { id: 3, name: 'Product Manager', email: 'pm@crema.com', role: 'PRODUCT_MANAGER' },
      }),
      'GET /api/admin/products': reply(200, { products: [BAMBINO, ENCORE] }),
      'GET /api/admin/comments?status=PENDING': reply(200, { comments: [PENDING_ONE] }),
    });

    const stock = renderApp('/admin/stock');
    expect(await screen.findByRole('heading', { name: 'Stock levels' })).toBeInTheDocument();
    expect(within(await rowOf('Baratza Encore')).getByText('Only 3 left')).toBeInTheDocument();
    stock.unmount();

    renderApp('/admin/comments');
    expect(await screen.findByRole('heading', { name: 'Comment approval' })).toBeInTheDocument();
    expect(await screen.findByText('Ayse Kaya')).toBeInTheDocument();
  });
});
