import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import QuantityStepper, { clampQuantity } from '../components/QuantityStepper.jsx';
import ProductReviews from '../components/ProductReviews.jsx';
import { StarRating } from '../components/StarRating.jsx';
import { productsApi } from '../api/endpoints.js';
import { useAddToCart } from '../hooks/useAddToCart.js';
import { useCart } from '../context/CartContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatPrice, stockLabel } from '../utils/format.js';
import { productImage } from '../utils/images.js';
import { sectionOf } from '../utils/sections.js';
import WishlistButton from '../components/WishlistButton.jsx';
import './ProductPage.css';

// Product page, route /products/:id (handbook 9.6). Owner: Sezin (SCRUM-16).
// Loads the product from GET /api/products/:id and shows every requirement 9 field
// and the stock count (req 3, 9).
export default function ProductPage() {
  const { id } = useParams();
  // One object for the whole request, so the page never shows an old product with a new id.
  const [state, setState] = useState({ id, status: 'loading', product: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // stale: the user moved to another product before this answer came back; ignore it.
    let stale = false;
    setState({ id, status: 'loading', product: null, error: '' });
    productsApi
      .get(id)
      .then(({ product }) => {
        if (!stale) setState({ id, status: 'ready', product, error: '' });
      })
      .catch((err) => {
        if (stale) return;
        // 404 = no such product, 400 = the id is not a number. Both mean "not found" here.
        const notFound = err.status === 404 || err.status === 400;
        setState({ id, status: notFound ? 'not-found' : 'error', product: null, error: err.message });
      });
    return () => {
      stale = true;
    };
  }, [id, attempt]);

  // Right after the id changes, the effect has not run yet: show loading, not the old product.
  const status = state.id === id ? state.status : 'loading';

  if (status === 'loading') {
    return (
      <PageMessage title="Loading product" text="One moment, the product is on its way." />
    );
  }

  if (status === 'not-found') {
    return (
      <PageMessage title="Product not found" text="This product does not exist or is no longer sold.">
        <Link to="/shop" className="btn btn-secondary">
          Back to shop
        </Link>
      </PageMessage>
    );
  }

  if (status === 'error') {
    return (
      <PageMessage title="Could not load this product" text={state.error}>
        <button type="button" className="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      </PageMessage>
    );
  }

  // key: when the id in the URL changes, the photo and the quantity start fresh.
  return <ProductDetails key={state.product.id} product={state.product} />;
}

// Empty, loading and error states (handbook 9.6): H3 title, one muted sentence, a secondary button.
function PageMessage({ title, text, children }) {
  return (
    <section className="container section empty-state" aria-live="polite">
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {children}
    </section>
  );
}

function ProductDetails({ product }) {
  const addToCart = useAddToCart();
  const [photo, setPhoto] = useState(1);
  const [quantity, setQuantity] = useState(1);

  const soldOut = product.quantityInStock <= 0;
  const discount = product.discountPercent ?? 0; // the sales manager's discount (SCRUM-119)
  const ratingCount = product.ratingCount ?? 0;
  const stock = stockLabel(product.quantityInStock);
  // SCRUM-143: the cart never holds more than the stock, so the stepper only offers what is left
  // after the units already in the cart. When the cart holds them all, the button opens the cart.
  const { cart } = useCart();
  const inCart = cart.items.find((item) => item.productId === product.id)?.quantity ?? 0;
  const left = Math.max(0, product.quantityInStock - inCart);
  const allInCart = !soldOut && left === 0;
  const photoNumbers = Array.from({ length: product.imageCount }, (_, i) => i + 1);
  // SCRUM-161: staff accounts cannot buy (the header has no cart for them), so they get a note, not the buttons.
  const { user } = useAuth();
  const isStaff = Boolean(user) && user.role !== 'CUSTOMER';

  function handleAddToCart() {
    if (isStaff || soldOut || allInCart) return;
    const qty = clampQuantity(quantity, left);
    // SCRUM-71: adds to the real cart and shows the toast (or the stock error).
    addToCart(product, qty);
  }

  return (
    <section className="product-page">
      <div className="container product-layout">
        {/* ----- Left: photo gallery ----- */}
        <div className="product-gallery">
          <div className="photo-panel product-photo-main">
            <img src={productImage(product, photo)} alt={`${product.name}, photo ${photo}`} />
          </div>

          {product.imageCount > 1 && (
            <div className="product-thumbs">
              {photoNumbers.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`photo-panel product-thumb${n === photo ? ' product-thumb-active' : ''}`}
                  aria-label={`Show photo ${n}`}
                  aria-pressed={n === photo}
                  onClick={() => setPhoto(n)}
                >
                  <img src={productImage(product, n)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ----- Right: product info ----- */}
        <div className="product-info">
          <Link
            to={`/shop/${sectionOf(product.category)}?category=${product.category.slug}`}
            className="product-category"
          >
            {product.category.name}
          </Link>
          <h1 className="product-title">{product.name}</h1>

          <a href="#reviews" className="product-rating">
            <StarRating value={product.averageRating} size={16} />
            {ratingCount === 0
              ? 'No ratings yet'
              : `${product.averageRating.toFixed(1)} from ${ratingCount} rating${ratingCount === 1 ? '' : 's'}`}
          </a>

          <div className="product-price-row">
            <p className="product-price">{formatPrice(product.price)}</p>
            {discount > 0 && (
              <>
                <s className="product-was">
                  <span className="product-sr">Before: </span>
                  {formatPrice(product.listPrice)}
                </s>
                <span className="product-discount">{discount}% off</span>
              </>
            )}
          </div>

          <p className={`product-stock product-stock-${stock.tone}`}>{stock.text}</p>

          <p className="product-description">{product.description}</p>

          {isStaff ? (
            <p className="product-buy-note" role="note">
              Staff accounts cannot buy products. Log in with a customer account to shop.
            </p>
          ) : (
            <div className="product-buy">
              <QuantityStepper
                value={quantity}
                max={left}
                onChange={setQuantity}
                disabled={soldOut || allInCart}
              />
              {allInCart ? (
                <Link to="/cart" className="btn btn-primary product-add">
                  <ShoppingBag size={18} strokeWidth={1.5} />
                  All {product.quantityInStock} in your cart
                </Link>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary product-add"
                  disabled={soldOut}
                  onClick={handleAddToCart}
                >
                  {!soldOut && <ShoppingBag size={18} strokeWidth={1.5} />}
                  {soldOut ? 'Sold out' : 'Add to cart'}
                </button>
              )}
              <WishlistButton product={product} />
            </div>
          )}

          {/* SCRUM-161: some units are already in the cart, so say how many more can be added. */}
          {!isStaff && inCart > 0 && left > 0 && (
            <p className="product-buy-note">
              You already have {inCart} in your cart, so you can add up to {left} more.
            </p>
          )}

          {!isStaff && soldOut && (
            <p className="product-soldout-note">
              This product is sold out, so it cannot be added to the cart right now. You can still
              find it in search.
            </p>
          )}

          {/* ----- Specs: all requirement 9 fields not shown above ----- */}
          <dl className="product-specs">
            <SpecRow label="Product ID" value={product.id} />
            <SpecRow label="Serial number" value={product.serialNumber} />
            <SpecRow label="Model" value={product.model} />
            <SpecRow label="Warranty" value={product.warrantyStatus} />
            <SpecRow label="Distributor" value={product.distributor} />
            <SpecRow label="Stock" value={`${product.quantityInStock} units`} />
          </dl>
        </div>
      </div>
      <ProductReviews product={product} />
    </section>
  );
}

function SpecRow({ label, value }) {
  return (
    <div className="product-spec">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
