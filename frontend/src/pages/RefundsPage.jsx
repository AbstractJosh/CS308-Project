import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QuantityStepper from '../components/QuantityStepper.jsx';
import { ordersApi, refundsApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatPrice } from '../utils/format.js';
import { formatOrderDate } from '../utils/orderDates.js';
import './RefundsPage.css';

// Refunds page, route /refunds, only for logged-in customers (req 16, handbook 7.5). Owner: Sezin (SCRUM-127).
// Lists the customer's refund requests with their status, and every item that can still be returned
// with a "Request refund" button. The rules are the ones in docs/API.md ("Order history button"):
// the order is DELIVERED, it was placed less than 30 days ago (purchase date, not delivery date),
// and GET /refunds has no request for that order item. The backend checks the same rules again.
export const REFUND_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const REFUND_STATUSES = {
  PENDING: { label: 'Pending', className: 'status-processing' },
  APPROVED: { label: 'Approved', className: 'status-delivered' },
  REJECTED: { label: 'Rejected', className: 'status-cancelled' },
};

// The items of delivered orders that can still be returned, newest order first.
export function refundableItems(orders, refunds, now = Date.now()) {
  const requested = new Set(refunds.map((refund) => refund.orderItemId));
  return orders
    .filter((order) => order.status === 'DELIVERED' && now - new Date(order.createdAt).getTime() < REFUND_DAYS * DAY_MS)
    .flatMap((order) => order.items.map((item) => ({ order, item })))
    .filter(({ item }) => !requested.has(item.id));
}

export default function RefundsPage() {
  const { user } = useAuth();
  const isCustomer = user?.role === 'CUSTOMER';
  const [state, setState] = useState({ status: 'loading', orders: [], refunds: [], error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isCustomer) return undefined;
    let stale = false;
    setState((current) => ({ ...current, status: 'loading', error: '' }));
    Promise.all([ordersApi.list(), refundsApi.list()])
      .then(([{ orders }, { refunds }]) => !stale && setState({ status: 'ready', orders, refunds, error: '' }))
      .catch((err) => !stale && setState({ status: 'error', orders: [], refunds: [], error: err.message }));
    return () => {
      stale = true;
    };
  }, [isCustomer, attempt]);

  // Staff accounts cannot buy, so they have nothing to return (GET /refunds answers 403 for them).
  if (!isCustomer) {
    return <PageMessage title="Refunds are for customer accounts" text="Staff accounts do not buy products, so there is nothing to return." />;
  }

  if (state.status === 'loading') return <PageMessage title="Loading your refunds" text="One moment." />;

  if (state.status === 'error') {
    return (
      <PageMessage title="Could not load your refunds" text={state.error}>
        <button type="button" className="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      </PageMessage>
    );
  }

  const canReturn = refundableItems(state.orders, state.refunds);

  function handleRequested(refund) {
    setState((current) => ({ ...current, refunds: [refund, ...current.refunds] }));
  }

  return (
    <section className="refunds-page">
      <div className="container section">
        <header className="refunds-head">
          <p className="eyebrow">Returns</p>
          <h1>Refunds</h1>
          <p className="muted">
            You can return a delivered product within {REFUND_DAYS} days of the purchase. A sales manager checks every
            request; when it is approved, the amount you paid goes back to your card.
          </p>
        </header>

        <section className="refunds-block" aria-labelledby="refunds-requests-title">
          <h2 id="refunds-requests-title" className="refunds-title">
            Your refund requests
          </h2>
          {state.refunds.length === 0 ? (
            <p className="muted">You have not asked for a refund yet.</p>
          ) : (
            <ul className="refunds-list">
              {state.refunds.map((refund) => (
                <RefundRow key={refund.id} refund={refund} />
              ))}
            </ul>
          )}
        </section>

        <section className="refunds-block" aria-labelledby="refunds-returnable-title">
          <h2 id="refunds-returnable-title" className="refunds-title">
            Products you can return
          </h2>
          {canReturn.length === 0 ? (
            <p className="muted">
              Nothing to return right now. Only products from delivered orders of the last {REFUND_DAYS} days can be
              returned.
            </p>
          ) : (
            <ul className="refunds-list">
              {canReturn.map(({ order, item }) => (
                <ReturnableRow key={item.id} order={order} item={item} onRequested={handleRequested} />
              ))}
            </ul>
          )}
        </section>

        <Link to="/orders" className="text-link">
          Back to your orders
        </Link>
      </div>
    </section>
  );
}

function RefundStatus({ status }) {
  const known = REFUND_STATUSES[status] ?? { label: status, className: '' };
  return <span className={`status-pill ${known.className}`.trim()}>{known.label}</span>;
}

function RefundRow({ refund }) {
  return (
    <li className="card refunds-row">
      <div className="refunds-row-info">
        <p className="refunds-product">
          {refund.productName} <span className="muted">× {refund.quantity}</span>
        </p>
        <p className="muted refunds-meta">
          Order #{refund.orderId} · asked {formatOrderDate(refund.createdAt)}
          {refund.decidedAt && ` · decided ${formatOrderDate(refund.decidedAt)}`}
        </p>
      </div>
      <div className="refunds-row-side">
        <span className="refunds-amount">{formatPrice(refund.amount)}</span>
        <RefundStatus status={refund.status} />
      </div>
    </li>
  );
}

// One item that can be returned. "Request refund" opens the quantity (asked once, req 16), then sends it.
function ReturnableRow({ order, item, onRequested }) {
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState(item.quantity);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function handleSend() {
    setSending(true);
    setError('');
    try {
      const { refund } = await refundsApi.create({ orderItemId: item.id, quantity });
      onRequested(refund);
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  }

  return (
    <li className="card refunds-row">
      <div className="refunds-row-info">
        <p className="refunds-product">
          {item.name} <span className="muted">× {item.quantity}</span>
        </p>
        <p className="muted refunds-meta">
          Order #{order.id} · bought {formatOrderDate(order.createdAt)} · {formatPrice(item.unitPrice)} each
        </p>
        {error && (
          <p className="field-error refunds-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="refunds-row-side">
        {!open ? (
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
            Request refund
          </button>
        ) : (
          <div className="refunds-ask" role="group" aria-label={`Refund ${item.name}`}>
            {item.quantity > 1 && (
              <QuantityStepper value={quantity} max={item.quantity} onChange={setQuantity} disabled={sending} />
            )}
            <span className="refunds-amount">{formatPrice(item.unitPrice * quantity)}</span>
            <button type="button" className="btn btn-primary" onClick={handleSend} disabled={sending}>
              {sending ? 'Sending…' : 'Send request'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setOpen(false);
                setError('');
              }}
              disabled={sending}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </li>
  );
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
