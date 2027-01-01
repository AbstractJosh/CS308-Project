import { useEffect, useState } from 'react';
import { adminPricingApi } from '../../api/endpoints.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatPrice } from '../../utils/format.js';
import './PricingPage.css';

const RATE_ERROR = 'Discount must be a whole number from 0 to 99';
const PICK_ERROR = 'Pick at least one product';
const PRICE_ERROR = 'Price must be a number above 0 with at most 2 decimals';

function countText(count) {
  return `${count} ${count === 1 ? 'product' : 'products'}`;
}

function readRate(text) {
  const value = text.trim();
  return /^\d{1,2}$/.test(value) ? Number(value) : null;
}

function readPrice(text) {
  const value = text.trim();
  return /^\d+(\.\d{1,2})?$/.test(value) && Number(value) > 0 ? Number(value) : null;
}

function isWaitingForPrice(product) {
  return product.price == null;
}

function waitingText(count) {
  return `${countText(count)} ${count === 1 ? 'is' : 'are'} waiting for a price. Customers see a product after you set its price.`;
}

function discountedPrice(listPrice, rate) {
  return Math.round(listPrice * (100 - rate)) / 100;
}

function WaitingRow({ product, onSetPrice }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const errorId = `pricing-error-${product.id}`;

  async function handleSubmit(event) {
    event.preventDefault();
    const price = readPrice(text);
    if (price === null) {
      setError(PRICE_ERROR);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSetPrice(product, price);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <tr>
      <td />
      <td>
        {product.name}
        <span className="admin-pricing-sub">{product.model}</span>
      </td>
      <td colSpan={4}>
        <form className="admin-pricing-set" onSubmit={handleSubmit} noValidate>
          <input
            className={`input admin-pricing-rate${error ? ' input-error' : ''}`}
            inputMode="decimal"
            placeholder="Price (TRY)"
            aria-label={`Price for ${product.name}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            value={text}
            disabled={saving}
            onChange={(event) => {
              setText(event.target.value);
              setError('');
            }}
          />
          <button
            type="submit"
            className="btn btn-primary admin-pricing-small"
            aria-label={`Set price for ${product.name}`}
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Set price'}
          </button>
          {product.cost != null && <span className="muted">Cost: {formatPrice(product.cost)}</span>}
        </form>
        {error && (
          <p id={errorId} className="field-error" role="alert">
            {error}
          </p>
        )}
      </td>
    </tr>
  );
}

function PricingRow({ product, picked, rate, disabled, onPick }) {
  return (
    <tr>
      <td>
        <input
          type="checkbox"
          className="admin-pricing-check"
          aria-label={`Pick ${product.name}`}
          checked={picked}
          disabled={disabled}
          onChange={onPick}
        />
      </td>
      <td>
        {product.name}
        <span className="admin-pricing-sub">{product.model}</span>
      </td>
      <td className="admin-pricing-money">{formatPrice(product.listPrice)}</td>
      <td className="admin-pricing-money">{product.discountPercent > 0 ? `${product.discountPercent}%` : '-'}</td>
      <td className="admin-pricing-money">{formatPrice(product.price)}</td>
      <td className="admin-pricing-money admin-pricing-new">
        {picked && rate !== null ? formatPrice(discountedPrice(product.listPrice, rate)) : '-'}
      </td>
    </tr>
  );
}

export default function PricingPage() {
  const { notify } = useToast();
  const [state, setState] = useState({ status: 'loading', products: [], error: '' });
  const [reloadCount, setReloadCount] = useState(0);
  const [pickedIds, setPickedIds] = useState([]);
  const [rateText, setRateText] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setState((current) => ({ ...current, status: 'loading' }));
    adminPricingApi
      .list()
      .then((data) => active && setState({ status: 'ready', products: data.products ?? [], error: '' }))
      .catch((err) => active && setState({ status: 'error', products: [], error: err.message }));
    return () => {
      active = false;
    };
  }, [reloadCount]);

  const { products } = state;
  const ready = state.status === 'ready';
  const rate = readRate(rateText);
  const waiting = products.filter(isWaitingForPrice);
  const priced = products.filter((product) => !isWaitingForPrice(product));
  const allPicked = priced.length > 0 && pickedIds.length === priced.length;

  function togglePick(id) {
    setPickedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
    setFormError('');
  }

  function toggleAll() {
    setPickedIds(allPicked ? [] : priced.map((product) => product.id));
    setFormError('');
  }

  function replaceProduct(saved) {
    setState((current) => ({
      ...current,
      products: current.products.map((item) => (item.id === saved.id ? saved : item)),
    }));
  }

  async function savePrice(product, listPrice) {
    const { product: saved } = await adminPricingApi.setListPrice(product.id, listPrice);
    replaceProduct(saved);
    notify(`Price saved: ${product.name}`);
  }

  async function applyDiscount(event) {
    event.preventDefault();
    if (rate === null) {
      setFormError(RATE_ERROR);
      return;
    }
    if (pickedIds.length === 0) {
      setFormError(PICK_ERROR);
      return;
    }

    setSaving(true);
    setFormError('');
    const picked = products.filter((product) => pickedIds.includes(product.id));
    const failed = [];
    for (const product of picked) {
      try {
        const { product: saved } = await adminPricingApi.setDiscount(product.id, rate);
        replaceProduct(saved);
      } catch (err) {
        failed.push({ id: product.id, text: `${product.name}: ${err.message}` });
      }
    }
    setSaving(false);
    setPickedIds(failed.map((item) => item.id));

    const savedCount = picked.length - failed.length;
    if (failed.length > 0) {
      setFormError(`Saved ${savedCount} of ${picked.length}. ${failed.map((item) => item.text).join('. ')}`);
      return;
    }
    setRateText('');
    notify(rate === 0 ? `Discount removed: ${countText(savedCount)}` : `${rate}% discount saved: ${countText(savedCount)}`);
  }

  return (
    <div className="admin-pricing-page">
      <p className="eyebrow">Sales</p>
      <h2>
        Product <em>discounts</em>
      </h2>

      {state.status === 'loading' && <p className="muted">Loading products…</p>}

      {state.status === 'error' && (
        <div className="empty-state admin-pricing-message">
          <h3>Could not load the products</h3>
          <p className="muted">{state.error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadCount((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {ready && products.length === 0 && (
        <div className="empty-state admin-pricing-message">
          <h3>No products yet</h3>
          <p className="muted">Products show up here once they are added.</p>
        </div>
      )}

      {ready && products.length > 0 && (
        <>
          <form className="admin-pricing-form" onSubmit={applyDiscount} noValidate>
            <label className="field">
              <span className="field-label">Discount (%)</span>
              <input
                className={`input admin-pricing-rate${formError === RATE_ERROR ? ' input-error' : ''}`}
                inputMode="numeric"
                aria-invalid={formError === RATE_ERROR ? true : undefined}
                aria-describedby="pricing-help"
                value={rateText}
                disabled={saving}
                onChange={(event) => {
                  setRateText(event.target.value);
                  setFormError('');
                }}
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Apply discount'}
            </button>
            <p id="pricing-help" className="muted admin-pricing-help">
              {countText(pickedIds.length)} picked. 0 removes the discount.
            </p>
          </form>
          {formError && (
            <p className="field-error admin-pricing-error" role="alert">
              {formError}
            </p>
          )}
          {waiting.length > 0 && <p className="admin-pricing-waiting">{waitingText(waiting.length)}</p>}

          <div className="admin-pricing-table-wrap">
            <table className="admin-pricing-table">
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      className="admin-pricing-check"
                      aria-label="Pick all products"
                      checked={allPicked}
                      disabled={saving || priced.length === 0}
                      onChange={toggleAll}
                    />
                  </th>
                  <th scope="col">Product</th>
                  <th scope="col">List price</th>
                  <th scope="col">Discount</th>
                  <th scope="col">Price now</th>
                  <th scope="col">New price</th>
                </tr>
              </thead>
              <tbody>
                {waiting.map((product) => (
                  <WaitingRow key={product.id} product={product} onSetPrice={savePrice} />
                ))}
                {priced.map((product) => (
                  <PricingRow
                    key={product.id}
                    product={product}
                    picked={pickedIds.includes(product.id)}
                    rate={rate}
                    disabled={saving}
                    onPick={() => togglePick(product.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
