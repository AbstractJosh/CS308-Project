import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import OrderStatusPill from '../components/OrderStatusPill.jsx';
import { formatPrice } from '../utils/format.js';
import { formatOrderDate } from '../utils/orderDates.js';
import { ordersApi } from '../api/endpoints.js';
import { useToast } from '../context/ToastContext.jsx';
import './OrderHistoryPage.css';

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'IN_TRANSIT', label: 'In transit' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

function PageMessage({ title, text, children }) {
  return (
    <div className="section empty-state">
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {children}
    </div>
  );
}

function itemSummary(items) {
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  const names = items.map((item) => item.name).join(', ');
  return `${units} ${units === 1 ? 'item' : 'items'} · ${names}`;
}

export default function OrderHistoryPage() {
  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState('ALL');
  const { notify } = useToast();
  // SCRUM-82 (Ulukan): the order asking "Cancel this order?" and whether that cancel is being sent.
  const [confirmId, setConfirmId] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  async function cancelOrder(order) {
    setCancelling(true);
    try {
      const { order: cancelled } = await ordersApi.cancel(order.id);
      setOrders((current) => current.map((item) => (item.id === cancelled.id ? cancelled : item)));
      setConfirmId(null);
      notify(`Order #${order.id} was cancelled`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setCancelling(false);
    }
  }

  useEffect(() => {
    let stale = false;
    setStatus('loading');
    ordersApi
      .list()
      .then((data) => {
        if (stale) return;
        setOrders(data.orders);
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

  const shown = filter === 'ALL' ? orders : orders.filter((order) => order.status === filter);

  return (
    <section className="section">
      <div className="container">
        <div className="orders-head">
          <p className="eyebrow">Your account</p>
          <h1>
            Order <em>history</em>
          </h1>
          {status === 'ready' && orders.length > 0 && (
            <p className="muted orders-head-note">
              Need to return something?{' '}
              <Link to="/refunds" className="text-link">
                Refund requests
              </Link>
            </p>
          )}
        </div>

        {status === 'loading' && <PageMessage title="Loading orders" text="This only takes a moment." />}

        {status === 'error' && (
          <PageMessage title="Something went wrong" text={error}>
            <button type="button" className="btn btn-secondary" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </button>
          </PageMessage>
        )}

        {status === 'ready' && orders.length === 0 && (
          <PageMessage title="No orders yet" text="Your orders will show up here after you check out.">
            <Link to="/shop" className="btn btn-secondary">
              Back to shop
            </Link>
          </PageMessage>
        )}

        {status === 'ready' && orders.length > 0 && (
          <div className="order-filters" role="group" aria-label="Filter orders by status">
            {FILTERS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={filter === option.value ? 'chip chip-active' : 'chip'}
                aria-pressed={filter === option.value}
                onClick={() => setFilter(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}

        {status === 'ready' && orders.length > 0 && shown.length === 0 && (
          <PageMessage title="No orders with this status" text="Pick another status to see your other orders.">
            <button type="button" className="btn btn-secondary" onClick={() => setFilter('ALL')}>
              Show all orders
            </button>
          </PageMessage>
        )}

        {status === 'ready' && shown.length > 0 && (
          <ul className="order-list">
            {shown.map((order) => (
              <li key={order.id}>
                <Link to={`/orders/${order.id}`} className="order-row">
                  <div className="order-row-main">
                    <p className="order-row-meta">
                      Order #{order.id} · {formatOrderDate(order.createdAt)}
                    </p>
                    <h2 className="order-row-title">{itemSummary(order.items)}</h2>
                  </div>
                  <div className="order-row-side">
                    <OrderStatusPill status={order.status} />
                    <span className="order-row-total">{formatPrice(order.total)}</span>
                    <ArrowRight size={20} strokeWidth={1.5} aria-hidden="true" className="order-row-arrow" />
                  </div>
                </Link>
                {/* Only a PROCESSING order can be cancelled (req 14); the button sits outside the link. */}
                {order.status === 'PROCESSING' && (
                  <div className="order-cancel">
                    {confirmId === order.id ? (
                      <>
                        <span className="order-cancel-question">Cancel order #{order.id}?</span>
                        <button
                          type="button"
                          className="btn btn-secondary order-cancel-btn"
                          disabled={cancelling}
                          onClick={() => cancelOrder(order)}
                        >
                          {cancelling ? 'Cancelling…' : 'Yes, cancel'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary order-cancel-btn"
                          disabled={cancelling}
                          onClick={() => setConfirmId(null)}
                        >
                          Keep order
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary order-cancel-btn"
                        aria-label={`Cancel order #${order.id}`}
                        onClick={() => setConfirmId(order.id)}
                      >
                        Cancel order
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
