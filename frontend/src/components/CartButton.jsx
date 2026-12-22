import { useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useCart } from '../context/CartContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAddToCart } from '../hooks/useAddToCart.js';
import { MAX_QUANTITY } from './QuantityStepper.jsx';
import './CartButton.css';

// "Add to cart" on a product card. Once the product is in the cart, the button shrinks into a "+"
// and uncovers a trash can (takes all of them out) and how many are in the cart.
export default function CartButton({ product }) {
  const { cart, addItem, removeItem } = useCart();
  const { notify } = useToast();
  const addToCart = useAddToCart();
  const addButton = useRef(null);
  // One change after another: with quick clicks an older answer could otherwise arrive last.
  const queue = useRef(Promise.resolve());

  const inCart = cart.items.find((item) => item.productId === product.id)?.quantity ?? 0;
  const shown = useRef(1); // keeps the last number while the button slides back over it
  if (inCart) shown.current = inCart;
  const full = inCart >= Math.min(product.quantityInStock, MAX_QUANTITY);

  function inTurn(change) {
    queue.current = queue.current.then(change).catch((err) => notify(err.message, 'error'));
  }

  function add() {
    // The number shows every further one, so only the first gets a toast.
    inTurn(() => (inCart ? addItem(product, 1) : addToCart(product, 1)));
  }

  function removeAll() {
    addButton.current.focus(); // the trash can is about to disappear
    inTurn(async () => {
      await removeItem(product.id);
      notify(`${product.name} was removed from your cart`);
    });
  }

  return (
    <div className={`cart-button${inCart ? ' cart-button-open' : ''}`}>
      {/* Always there: the button has to slide back over it when the product is taken out. */}
      <div className="cart-button-under" inert={!inCart} aria-hidden={!inCart}>
        <button
          type="button"
          className="cart-button-remove"
          aria-label={`Remove ${product.name} from cart`}
          onClick={removeAll}
        >
          <Trash2 size={16} strokeWidth={1.6} />
        </button>
        <span className="cart-button-count" aria-live="polite">
          <span key={shown.current} className="cart-button-number">
            {shown.current}
          </span>
          <span className="cart-button-hint"> in cart</span>
        </span>
      </div>
      <button
        ref={addButton}
        type="button"
        className="btn btn-primary btn-sm cart-button-add"
        aria-label={inCart ? `Add one more ${product.name}` : `Add ${product.name} to cart`}
        disabled={inCart ? full : !product.inStock}
        onClick={add}
      >
        {inCart > 0 && <Plus size={17} strokeWidth={1.8} />}
        {!inCart && (product.inStock ? 'Add to cart' : 'Sold out')}
      </button>
    </div>
  );
}
