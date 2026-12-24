import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CategoriesPage from '../src/pages/admin/CategoriesPage.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';

// SCRUM-139 part 2: the page calls adminCategoriesApi; the tests swap in this in-memory version,
// which answers like Murat's routes in docs/API.md (409 for a taken name or a category with products).
const fake = vi.hoisted(() => {
  const start = () => [
    { id: 1, name: 'Grinders', slug: 'grinders', section: 'grinders', description: null, productCount: 3 },
    { id: 2, name: 'Milk Frothers', slug: 'milk-frothers', section: 'accessories', description: null, productCount: 0 },
  ];
  const store = { categories: start(), nextId: 3, failList: false };
  const conflict = (message) => Object.assign(new Error(message), { status: 409 });
  const api = {
    list: vi.fn(async () => {
      if (store.failList) throw new Error('Cannot reach the server right now');
      return { categories: store.categories.map((c) => ({ ...c })) };
    }),
    create: vi.fn(async ({ name, section, description }) => {
      if (store.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
        throw conflict('A category with this name or slug already exists');
      }
      const category = {
        id: store.nextId++,
        name,
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        section,
        description: description ?? null,
        productCount: 0,
      };
      store.categories.push(category);
      return { category: { ...category } };
    }),
    setSection: vi.fn(async (id, section) => {
      const category = store.categories.find((c) => c.id === id);
      category.section = section;
      return { category: { ...category } };
    }),
    remove: vi.fn(async (id) => {
      const category = store.categories.find((c) => c.id === id);
      if (category.productCount > 0) throw conflict('This category still has products');
      store.categories = store.categories.filter((c) => c.id !== id);
    }),
  };
  return { store, start, api };
});

vi.mock('../src/api/endpoints.js', async (importOriginal) => ({
  ...(await importOriginal()),
  adminCategoriesApi: fake.api,
}));

function renderPage() {
  return render(
    <ToastProvider>
      <CategoriesPage />
    </ToastProvider>
  );
}

// The category name in the table, not the section of the same name in the dropdowns.
async function rowOf(name) {
  const matches = await screen.findAllByText(name, { ignore: 'option, script, style' });
  return matches.map((node) => node.closest('tr')).find(Boolean);
}

describe('Admin CategoriesPage', () => {
  beforeEach(() => {
    fake.store.categories = fake.start();
    fake.store.nextId = 3;
    fake.store.failList = false;
    vi.clearAllMocks();
  });

  it('lists the categories with their product count and section', async () => {
    renderPage();
    const grinders = await rowOf('Grinders');
    expect(within(grinders).getByText('3 products')).toBeInTheDocument();
    expect(within(grinders).getByLabelText('Section of Grinders')).toHaveValue('grinders');

    const frothers = await rowOf('Milk Frothers');
    expect(within(frothers).getByText('0 products')).toBeInTheDocument();
    expect(within(frothers).getByText('milk-frothers')).toBeInTheDocument();
    expect(within(frothers).getByLabelText('Section of Milk Frothers')).toHaveValue('accessories');
  });

  it('adds a category with its section and clears the form', async () => {
    const user = userEvent.setup();
    renderPage();
    await rowOf('Grinders');

    await user.type(screen.getByLabelText('Name'), '  Cold Brew  ');
    await user.selectOptions(screen.getByLabelText('Section'), 'brewers');
    await user.type(screen.getByLabelText('Description (optional)'), 'Slow, cold extraction');
    await user.click(screen.getByRole('button', { name: 'Add category' }));

    expect(fake.api.create).toHaveBeenCalledWith({
      name: 'Cold Brew',
      section: 'brewers',
      description: 'Slow, cold extraction',
    });
    const row = await rowOf('Cold Brew');
    expect(within(row).getByLabelText('Section of Cold Brew')).toHaveValue('brewers');
    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(await screen.findByText('Category added: Cold Brew')).toBeInTheDocument();
  });

  it('asks for a name and a section before sending anything', async () => {
    const user = userEvent.setup();
    renderPage();
    await rowOf('Grinders');

    await user.click(screen.getByRole('button', { name: 'Add category' }));
    expect(screen.getByText('Enter a name')).toBeInTheDocument();
    expect(screen.getByText('Choose a section', { selector: '.field-error' })).toBeInTheDocument();
    expect(fake.api.create).not.toHaveBeenCalled();
  });

  it('shows the server message when the name is already taken', async () => {
    const user = userEvent.setup();
    renderPage();
    await rowOf('Grinders');

    await user.type(screen.getByLabelText('Name'), 'grinders');
    await user.selectOptions(screen.getByLabelText('Section'), 'grinders');
    await user.click(screen.getByRole('button', { name: 'Add category' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A category with this name or slug already exists');
    expect(screen.getByLabelText('Name')).toHaveValue('grinders');
  });

  it('moves a category to another section', async () => {
    const user = userEvent.setup();
    renderPage();
    const row = await rowOf('Milk Frothers');
    const save = within(row).getByRole('button', { name: 'Save section of Milk Frothers' });
    expect(save).toBeDisabled();

    await user.selectOptions(within(row).getByLabelText('Section of Milk Frothers'), 'brewers');
    expect(save).toBeEnabled();
    await user.click(save);

    expect(fake.api.setSection).toHaveBeenCalledWith(2, 'brewers');
    expect(await screen.findByText('Milk Frothers moved to Manual Brewers')).toBeInTheDocument();
    expect(save).toBeDisabled();
  });

  it('deletes an empty category', async () => {
    const user = userEvent.setup();
    renderPage();
    const row = await rowOf('Milk Frothers');

    await user.click(within(row).getByRole('button', { name: 'Delete Milk Frothers' }));

    expect(fake.api.remove).toHaveBeenCalledWith(2);
    expect(await screen.findByText('Category deleted: Milk Frothers')).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: /Milk Frothers/ })).not.toBeInTheDocument();
  });

  it('does not delete a category that still has products and says why', async () => {
    const user = userEvent.setup();
    renderPage();
    const row = await rowOf('Grinders');

    await user.click(within(row).getByRole('button', { name: 'Delete Grinders' }));

    expect(fake.api.remove).not.toHaveBeenCalled();
    expect(within(row).getByRole('alert')).toHaveTextContent(
      'This category still has 3 products. Move or remove them first.'
    );
    expect(await rowOf('Grinders')).toBeTruthy();
  });

  it('shows the 409 message if products were added after the page loaded', async () => {
    const user = userEvent.setup();
    renderPage();
    const row = await rowOf('Milk Frothers');
    fake.store.categories.find((c) => c.id === 2).productCount = 1;

    await user.click(within(row).getByRole('button', { name: 'Delete Milk Frothers' }));

    // the page reloads the counts and says how many there are now
    expect(await within(row).findByRole('alert')).toHaveTextContent(
      'This category still has 1 product. Move or remove them first.'
    );
    expect(within(row).getByText('1 product')).toBeInTheDocument();
  });

  it('explains a refused delete when only removed products are left', async () => {
    const user = userEvent.setup();
    renderPage();
    const row = await rowOf('Milk Frothers');
    // the page says 0 products, but the server still counts a product removed from the shop
    fake.api.remove.mockRejectedValueOnce(Object.assign(new Error('This category still has products'), { status: 409 }));

    await user.click(within(row).getByRole('button', { name: 'Delete Milk Frothers' }));

    expect(await within(row).findByRole('alert')).toHaveTextContent(
      'This category still holds products that were removed from the shop, so it cannot be deleted.'
    );
  });

  it('offers to try again when the list cannot be loaded', async () => {
    const user = userEvent.setup();
    fake.store.failList = true;
    renderPage();

    expect(await screen.findByText('Could not load the categories')).toBeInTheDocument();
    fake.store.failList = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await rowOf('Grinders')).toBeInTheDocument();
  });
});
