import { Link } from 'react-router-dom';
import { formatPrice, stockLabel } from '../utils/format.js';
import { productImage } from '../utils/images.js';
import CartButton from './CartButton.jsx';
import ProductBadge from './ProductBadge.jsx';
import './ProductCard.css';

// The product card of the look sample (PDF page 2): photo, name, category and stock, then the
// price and an "Add to cart" button. The stock line already says "Only 2 left" or "Sold out",
// so the photo badge is shown only for best sellers that are well stocked.
const LOW_STOCK_LIMIT = 5;

export default function ProductCard({ product }) {
  const stock = stockLabel(product.quantityInStock);
  const showBadge = product.quantityInStock > LOW_STOCK_LIMIT;

  return (
    <article className="card hover-lift product-card">
      <div className="photo-panel product-card-photo">
        <img src={productImage(product)} alt={product.name} loading="lazy" decoding="async" />
        {showBadge && <ProductBadge product={product} className="product-card-badge" />}
      </div>
      <div className="product-card-body">
        <h3 className="product-card-name">
          <Link to={`/products/${product.id}`} className="product-card-link">
            {product.name}
          </Link>
        </h3>
        <p className="product-card-meta">
          <span className="product-card-category">{product.category?.name}</span>
          <span className={`product-card-stock product-card-stock-${stock.tone}`}>{stock.text}</span>
        </p>
        <div className="product-card-footer">
          <span className="product-card-price">{formatPrice(product.price)}</span>
          <CartButton product={product} />
        </div>
      </div>
    </article>
  );
}
