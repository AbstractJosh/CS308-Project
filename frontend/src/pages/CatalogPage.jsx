import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard.jsx';
import { categoriesApi, productsApi } from '../api/endpoints.js';
import { SECTION_KEYS, categoriesIn, sectionLabel, sectionOf } from '../utils/sections.js';
import './CatalogPage.css';

const SORT_OPTIONS = [
  { value: '', label: 'Featured' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'popularity', label: 'Most popular' },
];

function shopPath({ section, category, query, sort }) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (query) params.set('q', query);
  if (sort) params.set('sort', sort);
  const search = params.toString();
  return `/shop${section ? `/${section}` : ''}${search ? `?${search}` : ''}`;
}

function PageTitle({ name, query }) {
  if (query) {
    return (
      <h1>
        Search <em>results</em>
      </h1>
    );
  }
  if (!name) {
    return (
      <h1>
        Our <em>shop</em>
      </h1>
    );
  }
  const words = name.split(' ');
  const lastWord = words.pop();
  return (
    <h1>
      {words.length > 0 && `${words.join(' ')} `}
      <em>{lastWord}</em>
    </h1>
  );
}

function CategoryChip({ to, label, active }) {
  const chipRef = useRef(null);

  useEffect(() => {
    if (active) chipRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [active]);

  return (
    <Link
      ref={chipRef}
      to={to}
      className={`chip${active ? ' chip-active' : ''}`}
      aria-current={active ? 'page' : undefined}
    >
      {label}
    </Link>
  );
}

function PageMessage({ title, text, children }) {
  return (
    <div className="section empty-state catalog-message">
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {children}
    </div>
  );
}

export default function CatalogPage() {
  const { category: slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const section = SECTION_KEYS.includes(slug) ? slug : '';
  const pickedSlug = (section ? searchParams.get('category') : slug) ?? '';
  const query = searchParams.get('q')?.trim() ?? '';
  const sortParam = searchParams.get('sort') ?? '';
  const sort = SORT_OPTIONS.some((option) => option.value === sortParam) ? sortParam : '';
  const requestKey = `${pickedSlug}?${query}&${sort}`;
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [requestedKey, setRequestedKey] = useState(requestKey);

  if (requestKey !== requestedKey) {
    setRequestedKey(requestKey);
    setStatus('loading');
  }

  useEffect(() => {
    let stale = false;
    setStatus('loading');
    const productRequest = productsApi.browse({ category: pickedSlug || undefined, q: query, sort }).catch((err) => {
      if (err.status === 400 && pickedSlug) return { products: [] };
      throw err;
    });
    Promise.all([categoriesApi.list(), productRequest])
      .then(([categoryData, productData]) => {
        if (stale) return;
        setCategories(categoryData.categories);
        setProducts(productData.products);
        setStatus('ready');
      })
      .catch((err) => {
        if (stale) return;
        setError(err.message);
        setStatus('error');
      });
    return () => {
      stale = true;
    };
  }, [pickedSlug, query, sort, attempt]);

  function handleSortChange(event) {
    const next = new URLSearchParams(searchParams);
    if (event.target.value) next.set('sort', event.target.value);
    else next.delete('sort');
    setSearchParams(next);
  }

  const category = categories.find((item) => item.slug === pickedSlug);
  const unknownCategory = status === 'ready' && Boolean(pickedSlug) && !category;

  if (status === 'ready' && category && sectionOf(category) !== section) {
    return <Navigate to={shopPath({ section: sectionOf(category), category: pickedSlug, query, sort })} replace />;
  }

  const chipCategories = section ? categoriesIn(section, categories) : categories;
  const shownProducts =
    section && !pickedSlug
      ? products.filter((product) => chipCategories.some((item) => item.slug === product.category.slug))
      : products;
  const placeName = category?.name ?? sectionLabel(section);
  const clearSearchPath = shopPath({ section, category: pickedSlug, sort });
  const eyebrow = query ? 'Search' : 'Shop';

  return (
    <section className="section">
      <div className="container">
        <div className="catalog-head">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <PageTitle name={sectionLabel(section)} query={query} />
            {query && (
              <p className="muted catalog-description">
                Results for “{query}”{placeName && ` in ${placeName}`}.
                {status === 'ready' && shownProducts.length > 0 && (
                  <>
                    {' '}
                    <Link to={clearSearchPath} className="text-link">
                      Clear search
                    </Link>
                  </>
                )}
              </p>
            )}
            {!query && category && <p className="muted catalog-description">{category.description}</p>}
          </div>
          {!unknownCategory && (
            <div className="catalog-tools">
              {status === 'ready' && (
                <p className="catalog-count">
                  {shownProducts.length} {shownProducts.length === 1 ? 'PRODUCT' : 'PRODUCTS'}
                </p>
              )}
              <label className="catalog-sort">
                <span className="field-label">Sort by</span>
                <select className="input" value={sort} onChange={handleSortChange}>
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>

        {/* A section with a single category has nothing to filter. */}
        {chipCategories.length > 1 && (
          <nav className="catalog-chips" aria-label="Categories">
            <CategoryChip to={shopPath({ section, query, sort })} label="All" active={!pickedSlug} />
            {chipCategories.map((item) => (
              <CategoryChip
                key={item.id}
                to={shopPath({ section: sectionOf(item), category: item.slug, query, sort })}
                label={item.name}
                active={item.slug === pickedSlug}
              />
            ))}
          </nav>
        )}

        <h2 className="catalog-results-title">Products</h2>

        {status === 'loading' && <PageMessage title="Loading products" text="This only takes a moment." />}

        {status === 'error' && (
          <PageMessage title="Something went wrong" text={error}>
            <button type="button" className="btn btn-secondary" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </button>
          </PageMessage>
        )}

        {unknownCategory && (
          <PageMessage title="Category not found" text="This category does not exist.">
            <Link to="/shop" className="btn btn-secondary">
              Back to shop
            </Link>
          </PageMessage>
        )}

        {status === 'ready' && !unknownCategory && shownProducts.length === 0 && query && (
          <PageMessage title="No matches" text={`Nothing matches “${query}”. Try another word.`}>
            <Link to={clearSearchPath} className="btn btn-secondary">
              Clear search
            </Link>
          </PageMessage>
        )}

        {status === 'ready' && !unknownCategory && shownProducts.length === 0 && !query && (
          <PageMessage
            title="Nothing here yet"
            text={`There are no products in this ${category ? 'category' : 'section'}.`}
          >
            <Link to="/shop" className="btn btn-secondary">
              Back to shop
            </Link>
          </PageMessage>
        )}

        {status === 'ready' && !unknownCategory && shownProducts.length > 0 && (
          <div className="product-grid">
            {shownProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
