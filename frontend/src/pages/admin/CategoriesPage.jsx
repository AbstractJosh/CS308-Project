import { useEffect, useState } from 'react';
import { useToast } from '../../context/ToastContext.jsx';
import { adminCategoriesApi } from '../../api/endpoints.js';
import { SECTIONS, sectionOf, sectionLabel } from '../../utils/sections.js';
import './CategoriesPage.css';

// SCRUM-139 part 2 (Neslihan): the product manager's categories page, /admin/categories.
// List with product counts, add a category (name, section, description), change its section,
// delete an empty one. Murat's routes (SCRUM-77, SCRUM-154) do the work, see docs/API.md.

const EMPTY_FORM = { name: '', section: '', description: '' };

function productText(count) {
  return `${count} ${count === 1 ? 'product' : 'products'}`;
}

// The same checks as the API, so the form answers before anything is sent.
function formErrors(form) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'Enter a name';
  else if (name.length > 80) errors.name = 'Name can be at most 80 characters';
  if (!form.section) errors.section = 'Choose a section';
  return errors;
}

function SectionSelect({ id, value, onChange, label, invalid, describedBy, children }) {
  return (
    <select
      id={id}
      className={`input admin-categories-select${invalid ? ' input-error' : ''}`}
      aria-label={label}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {children}
      {SECTIONS.map((section) => (
        <option key={section.key} value={section.key}>
          {section.label}
        </option>
      ))}
    </select>
  );
}

function CategoryRow({ category, draftSection, busy, error, onSectionChange, onSaveSection, onDelete }) {
  const current = sectionOf(category);
  const unchanged = draftSection === current;
  const errorId = `category-error-${category.id}`;

  return (
    <tr>
      <td>
        {category.name}
        <span className="admin-categories-sub">{category.slug}</span>
      </td>
      <td>{productText(category.productCount ?? 0)}</td>
      <td>
        <div className="admin-categories-actions">
          <SectionSelect
            value={draftSection}
            label={`Section of ${category.name}`}
            onChange={onSectionChange}
          />
          <button
            type="button"
            className="btn btn-secondary admin-categories-small"
            aria-label={`Save section of ${category.name}`}
            disabled={unchanged || busy}
            onClick={onSaveSection}
          >
            Save
          </button>
        </div>
      </td>
      <td>
        <button
          type="button"
          className="btn btn-secondary admin-categories-small"
          aria-label={`Delete ${category.name}`}
          aria-describedby={error ? errorId : undefined}
          disabled={busy}
          onClick={onDelete}
        >
          Delete
        </button>
        {error && (
          <span id={errorId} className="field-error admin-categories-error" role="alert">
            {error}
          </span>
        )}
      </td>
    </tr>
  );
}

export default function CategoriesPage() {
  const { notify } = useToast();
  const [state, setState] = useState({ status: 'loading', categories: [], error: '' });
  const [reloadCount, setReloadCount] = useState(0);
  const [drafts, setDrafts] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [busyIds, setBusyIds] = useState({});
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState({});
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let active = true;
    setState((current) => ({ ...current, status: 'loading' }));
    adminCategoriesApi
      .list()
      .then((data) => {
        if (!active) return;
        const categories = data.categories ?? [];
        setState({ status: 'ready', categories, error: '' });
        setDrafts(Object.fromEntries(categories.map((category) => [category.id, sectionOf(category)])));
        setRowErrors({});
      })
      .catch((err) => active && setState({ status: 'error', categories: [], error: err.message }));
    return () => {
      active = false;
    };
  }, [reloadCount]);

  function setBusy(id, value) {
    setBusyIds((current) => ({ ...current, [id]: value }));
  }

  function setRowError(id, message) {
    setRowErrors((current) => ({ ...current, [id]: message }));
  }

  function replaceCategory(saved) {
    setState((current) => ({
      ...current,
      categories: current.categories.map((item) => (item.id === saved.id ? saved : item)),
    }));
    setDrafts((current) => ({ ...current, [saved.id]: sectionOf(saved) }));
  }

  async function saveSection(category) {
    setBusy(category.id, true);
    setRowError(category.id, undefined);
    try {
      const { category: saved } = await adminCategoriesApi.setSection(category.id, drafts[category.id]);
      replaceCategory(saved);
      notify(`${saved.name} moved to ${sectionLabel(sectionOf(saved))}`);
    } catch (err) {
      setRowError(category.id, err.message);
    } finally {
      setBusy(category.id, false);
    }
  }

  async function deleteCategory(category) {
    const count = category.productCount ?? 0;
    if (count > 0) {
      setRowError(category.id, `This category still has ${productText(count)}. Move or remove them first.`);
      return;
    }
    setBusy(category.id, true);
    setRowError(category.id, undefined);
    try {
      await adminCategoriesApi.remove(category.id);
      setState((current) => ({
        ...current,
        categories: current.categories.filter((item) => item.id !== category.id),
      }));
      notify(`Category deleted: ${category.name}`);
    } catch (err) {
      setBusy(category.id, false);
      if (err.status !== 409) {
        setRowError(category.id, err.message);
        return;
      }
      // Refused although the page showed 0: either products were added since the page loaded,
      // or the category holds products that were removed from the shop (the server counts
      // those too, the list does not). Reload the counts to tell which.
      const fresh = await adminCategoriesApi
        .list()
        .then((data) => data.categories ?? [])
        .catch(() => null);
      const now = fresh?.find((item) => item.id === category.id);
      if (fresh) setState((current) => ({ ...current, categories: fresh }));
      setRowError(
        category.id,
        now && now.productCount > 0
          ? `This category still has ${productText(now.productCount)}. Move or remove them first.`
          : 'This category still holds products that were removed from the shop, so it cannot be deleted.'
      );
    }
  }

  function changeForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setFormError((current) => ({ ...current, [field]: undefined, server: undefined }));
  }

  async function addCategory(event) {
    event.preventDefault();
    const errors = formErrors(form);
    if (Object.keys(errors).length > 0) {
      setFormError(errors);
      return;
    }
    setAdding(true);
    setFormError({});
    const description = form.description.trim();
    try {
      const { category } = await adminCategoriesApi.create({
        name: form.name.trim(),
        section: form.section,
        ...(description ? { description } : {}),
      });
      setState((current) => ({ ...current, categories: [...current.categories, category] }));
      setDrafts((current) => ({ ...current, [category.id]: sectionOf(category) }));
      setForm(EMPTY_FORM);
      notify(`Category added: ${category.name}`);
    } catch (err) {
      setFormError({ server: err.message });
    } finally {
      setAdding(false);
    }
  }

  const ready = state.status === 'ready';

  return (
    <div className="admin-categories-page">
      <div className="admin-categories-header">
        <div>
          <p className="eyebrow">Catalog</p>
          <h2>Categories</h2>
        </div>
      </div>

      <form className="admin-categories-form" onSubmit={addCategory} noValidate>
        <h3>Add a category</h3>
        <div className="admin-categories-form-row">
          <div className="field">
            <label className="field-label" htmlFor="category-name">
              Name
            </label>
            <input
              id="category-name"
              className={`input${formError.name ? ' input-error' : ''}`}
              value={form.name}
              aria-invalid={formError.name ? true : undefined}
              aria-describedby={formError.name ? 'category-name-error' : undefined}
              onChange={(event) => changeForm('name', event.target.value)}
            />
            {formError.name && (
              <span id="category-name-error" className="field-error">
                {formError.name}
              </span>
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="category-section">
              Section
            </label>
            <SectionSelect
              id="category-section"
              value={form.section}
              invalid={Boolean(formError.section)}
              describedBy={formError.section ? 'category-section-error' : undefined}
              onChange={(value) => changeForm('section', value)}
            >
              <option value="">Choose a section</option>
            </SectionSelect>
            {formError.section && (
              <span id="category-section-error" className="field-error">
                {formError.section}
              </span>
            )}
          </div>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="category-description">
            Description (optional)
          </label>
          <input
            id="category-description"
            className="input"
            value={form.description}
            onChange={(event) => changeForm('description', event.target.value)}
          />
        </div>
        {formError.server && (
          <p className="field-error" role="alert">
            {formError.server}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={adding}>
          {adding ? 'Adding…' : 'Add category'}
        </button>
      </form>

      {state.status === 'loading' && <p className="muted">Loading categories…</p>}

      {state.status === 'error' && (
        <div className="empty-state admin-categories-message">
          <h3>Could not load the categories</h3>
          <p className="muted">{state.error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadCount((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {ready && state.categories.length === 0 && (
        <div className="empty-state admin-categories-message">
          <h3>No categories yet</h3>
          <p className="muted">Add the first one with the form above.</p>
        </div>
      )}

      {ready && state.categories.length > 0 && (
        <div className="admin-categories-table-wrap">
          <table className="admin-categories-table">
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col">Products</th>
                <th scope="col">Section</th>
                <th scope="col">Delete</th>
              </tr>
            </thead>
            <tbody>
              {state.categories.map((category) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  draftSection={drafts[category.id] ?? sectionOf(category)}
                  busy={Boolean(busyIds[category.id])}
                  error={rowErrors[category.id]}
                  onSectionChange={(value) => {
                    setDrafts((current) => ({ ...current, [category.id]: value }));
                    setRowError(category.id, undefined);
                  }}
                  onSaveSection={() => saveSection(category)}
                  onDelete={() => deleteCategory(category)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
