import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import HomeHero from '../components/HomeHero.jsx';
import ProductCard from '../components/ProductCard.jsx';
import { SECTIONS, categoriesIn, sectionPath } from '../utils/sections.js';
import { categoriesApi, productsApi } from '../api/endpoints.js';
import './HomePage.css';

const BEST_SELLER_COUNT = 3;

function byPopularity(first, second) {
  return second.popularity - first.popularity || first.id - second.id;
}

// "28 products", or nothing while the categories are loading or could not be loaded.
function productCountText(sectionKey, categories) {
  if (categories.length === 0) return '';
  const count = categoriesIn(sectionKey, categories).reduce((sum, category) => sum + category.productCount, 0);
  return count === 1 ? '1 product' : `${count} products`;
}

export default function HomePage() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    setStatus('loading');
    Promise.all([categoriesApi.list(), productsApi.list()])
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
  }, [attempt]);

  const bestSellers = [...products].sort(byPopularity).slice(0, BEST_SELLER_COUNT);
  const ready = status === 'ready';

  return (
    <>
      <HomeHero />

      <section className="home-section">
        <div className="container">
          <h2>Shop by section</h2>
          <div className="home-sections">
            {SECTIONS.map((section) => (
              <Link key={section.key} to={sectionPath(section.key)} className="card home-section-card">
                <img src={`/images/sections/${section.key}.jpg`} alt="" loading="lazy" />
                <h3>{section.label}</h3>
                <p>{productCountText(section.key, categories)}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {status === 'loading' && (
        <section className="section">
          <div className="container empty-state">
            <h3>Loading products</h3>
            <p className="muted">This only takes a moment.</p>
          </div>
        </section>
      )}

      {status === 'error' && (
        <section className="section">
          <div className="container empty-state home-message">
            <h3>Something went wrong</h3>
            <p className="muted">{error}</p>
            <button type="button" className="btn btn-secondary" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </button>
          </div>
        </section>
      )}

      {ready && (
        <section className="section home-section">
          <div className="container">
            <div className="home-section-head">
              <div>
                <p className="eyebrow">Most loved</p>
                <h2>
                  Our <em>best</em> sellers
                </h2>
              </div>
              <Link to="/shop" className="text-link">
                View all
              </Link>
            </div>
            <div className="product-grid">
              {bestSellers.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
