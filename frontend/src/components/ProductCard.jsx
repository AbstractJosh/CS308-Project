import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useAddToCart } from '../hooks/useAddToCart.js';
import { formatPrice, stockLabel } from '../utils/format.js';
import { productImage } from '../utils/images.js';
import './ProductCard.css';

// One product in a grid: home, section pages, search and wishlist.
// The whole card is a link to the product page; only the button adds to the cart.
export default function ProductCard({ product }) {
  const { user } = useAuth();
  const addToCart = useAddToCart();
  const isStaff = Boolean(user) && user.role !== 'CUSTOMER'; // staff look at the shop, they cannot buy
  const stock = stockLabel(product.quantityInStock);
  const discount = product.discountPercent ?? 0; // the sales manager's discount (SCRUM-119)

  return (
    <article className={`card product-card ${product.inStock ? '' : 'is-sold-out'}`.trim()}>
      <div className="product-card-photo">
        <img src={productImage(product)} alt={product.name} loading="lazy" />
        {discount > 0 && <span className="product-card-discount">{discount}% off</span>}
      </div>
      <div className="product-card-body">
        <h3 className="product-card-name">
          <Link to={`/products/${product.id}`} className="product-card-link">
            {product.name}
          </Link>
        </h3>
        <div className="product-card-meta">
          <span>{product.category?.name}</span>
          <span className={`product-card-stock is-${stock.tone}`}>{stock.text}</span>
        </div>
        <div className="product-card-footer">
          <p className="product-card-price">
            {formatPrice(product.price)}
            {discount > 0 && (
              <s className="product-card-was">
                <span className="product-card-sr">Before: </span>
                {formatPrice(product.listPrice)}
              </s>
            )}
          </p>
          {!isStaff && (
            <button
              type="button"
              className="btn btn-primary product-card-add"
              aria-label={`Add ${product.name} to cart`}
              disabled={!product.inStock}
              onClick={() => addToCart(product, 1)}
            >
              {product.inStock ? 'Add to cart' : 'Sold out'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
