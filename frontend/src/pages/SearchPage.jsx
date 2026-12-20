import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard.jsx';
import { productsApi } from '../api/endpoints.js';
import './CatalogPage.css';

const SORT_OPTIONS = [
  { value: '', label: 'Featured' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'popularity', label: 'Most popular' },
];

function PageMessage({ title, text, children }) {
  return (
    <div className="section empty-state catalog-message">
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {children}
    </div>
  );
}

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q')?.trim() ?? '';
  const sortParam = searchParams.get('sort') ?? '';
  const sort = SORT_OPTIONS.some((option) => option.value === sortParam) ? sortParam : '';
  const requestKey = `${query}&${sort}`;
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
    if (!query) return;
    let stale = false;
    setStatus('loading');
    productsApi
      .browse({ q: query, sort })
      .then((data) => {
        if (stale) return;
        setProducts(data.products);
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
  }, [query, sort, attempt]);

  function handleSortChange(event) {
    const next = new URLSearchParams(searchParams);
    if (event.target.value) next.set('sort', event.target.value);
    else next.delete('sort');
    setSearchParams(next);
  }

  const clearSearchPath = `/shop${sort ? `?sort=${sort}` : ''}`;

  return (
    <section className="section">
      <div className="container">
        <div className="catalog-head">
          <div>
            <p className="eyebrow">Search</p>
            <h1>
              Search <em>results</em>
            </h1>
            {query && (
              <p className="muted catalog-description">
                Results for “{query}”.{' '}
                <Link to={clearSearchPath} className="text-link">
                  Clear search
                </Link>
              </p>
            )}
          </div>
          {query && (
            <div className="catalog-tools">
              {status === 'ready' && (
                <p className="catalog-count">
                  {products.length} {products.length === 1 ? 'RESULT' : 'RESULTS'}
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

        <h2 className="catalog-results-title">Results</h2>

        {!query && (
          <PageMessage title="Search the shop" text="Type a word in the search box at the top to find a product.">
            <Link to="/shop" className="btn btn-secondary">
              Back to shop
            </Link>
          </PageMessage>
        )}

        {query && status === 'loading' && <PageMessage title="Searching" text="This only takes a moment." />}

        {query && status === 'error' && (
          <PageMessage title="Something went wrong" text={error}>
            <button type="button" className="btn btn-secondary" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </button>
          </PageMessage>
        )}

        {query && status === 'ready' && products.length === 0 && (
          <PageMessage title="No matches" text={`Nothing matches “${query}”. Try another word.`}>
            <Link to={clearSearchPath} className="btn btn-secondary">
              Clear search
            </Link>
          </PageMessage>
        )}

        {query && status === 'ready' && products.length > 0 && (
          <div className="product-grid">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
