import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download } from 'lucide-react';
import OrderStatusPill from '../components/OrderStatusPill.jsx';
import { formatPrice } from '../utils/format.js';
import { formatOrderDate } from '../utils/orderDates.js';
import { downloadInvoicePdf } from '../utils/invoicePdf.js';
import { ordersApi } from '../api/endpoints.js';
import { useToast } from '../context/ToastContext.jsx';
import './OrderDetailPage.css';

const STEPS = [
  { status: 'PROCESSING', label: 'Processing' },
  { status: 'IN_TRANSIT', label: 'In transit' },
  { status: 'DELIVERED', label: 'Delivered' },
];

function stepDate(order, step) {
  if (step.status === 'PROCESSING') return order.createdAt;
  if (step.status === 'DELIVERED') return order.deliveredAt;
  return null;
}

function OrderSteps({ order }) {
  const currentIndex = STEPS.findIndex((step) => step.status === order.status);
  return (
    <ol className="order-steps" aria-label="Order progress">
      {STEPS.map((step, index) => {
        const date = stepDate(order, step);
        let className = 'order-step';
        if (index < currentIndex) className += ' order-step-done';
        if (index === currentIndex) className += ' order-step-current';
        return (
          <li key={step.status} className={className} aria-current={index === currentIndex ? 'step' : undefined}>
            <span className="order-step-label">{step.label}</span>
            {date && <span className="order-step-date">{formatOrderDate(date)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

// The same PDF as on the order confirmation (req 4), for later.
function InvoiceButton({ invoice }) {
  const { notify } = useToast();
  const [downloading, setDownloading] = useState(false);

  async function handleClick() {
    setDownloading(true);
    try {
      await downloadInvoicePdf(invoice);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <button type="button" className="btn btn-secondary order-invoice" onClick={handleClick} disabled={downloading}>
      <Download size={16} strokeWidth={1.5} aria-hidden="true" />
      {downloading ? 'Downloading…' : 'Download invoice'}
    </button>
  );
}

function BackLink() {
  return (
    <Link to="/orders" className="order-back text-link">
      <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
      All orders
    </Link>
  );
}

function PageMessage({ title, text, children }) {
  return (
    <div className="section empty-state">
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {children}
    </div>
  );
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [requestedId, setRequestedId] = useState(id);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const { notify } = useToast();

  if (id !== requestedId) {
    setRequestedId(id);
    setStatus('loading');
    setConfirming(false);
  }

  async function cancelOrder() {
    setCancelling(true);
    try {
      const answer = await ordersApi.cancel(order.id);
      setOrder(answer.order);
      setConfirming(false);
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
      .get(id)
      .then((data) => {
        if (stale) return;
        setOrder(data.order);
        setStatus('ready');
      })
      .catch((err) => {
        if (stale) return;
        setError(err.message);
        setStatus(err.status === 404 ? 'missing' : 'error');
      });
    return () => {
      stale = true;
    };
  }, [id, attempt]);

  if (status !== 'ready') {
    return (
      <section className="order-page">
        <div className="container">
          <BackLink />
          {status === 'loading' && <PageMessage title="Loading order" text="This only takes a moment." />}
          {status === 'missing' && (
            <PageMessage title="Order not found" text="This order does not exist or belongs to another account.">
              <Link to="/orders" className="btn btn-secondary">
                Back to orders
              </Link>
            </PageMessage>
          )}
          {status === 'error' && (
            <PageMessage title="Something went wrong" text={error}>
              <button type="button" className="btn btn-secondary" onClick={() => setAttempt((count) => count + 1)}>
                Try again
              </button>
            </PageMessage>
          )}
        </div>
      </section>
    );
  }

  const units = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <section className="order-page">
      <div className="container">
        <BackLink />
        <div className="order-detail-head">
          <div>
            <h1>Order #{order.id}</h1>
            <p className="order-placed">Placed on {formatOrderDate(order.createdAt)}</p>
          </div>
          <OrderStatusPill status={order.status} />
        </div>

        {order.status === 'CANCELLED' ? (
          <p className="order-cancelled-note">This order was cancelled.</p>
        ) : (
          <OrderSteps order={order} />
        )}

        {order.status === 'PROCESSING' && (
          <div className="order-cancel-box">
            {confirming ? (
              <>
                <span className="order-cancel-question">Cancel order #{order.id}?</span>
                <button type="button" className="btn btn-secondary" disabled={cancelling} onClick={cancelOrder}>
                  {cancelling ? 'Cancelling…' : 'Yes, cancel'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={cancelling}
                  onClick={() => setConfirming(false)}
                >
                  Keep order
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={() => setConfirming(true)}>
                Cancel order
              </button>
            )}
          </div>
        )}

        <div className="order-detail-layout">
          <div className="order-items">
            <h2 className="order-section-title">Items</h2>
            <ul className="order-item-list">
              {order.items.map((item) => (
                <li key={item.id} className="card order-item">
                  <div className="order-item-info">
                    <Link to={`/products/${item.productId}`} className="order-item-name">
                      {item.name}
                    </Link>
                    <p className="order-item-model">{item.model}</p>
                    {order.status === 'DELIVERED' && (
                      <Link to={`/products/${item.productId}`} className="text-link order-item-review">
                        Rate and review
                      </Link>
                    )}
                  </div>
                  <p className="order-item-qty">
                    {item.quantity} × {formatPrice(item.unitPrice)}
                  </p>
                  <p className="order-item-total">{formatPrice(item.quantity * item.unitPrice)}</p>
                </li>
              ))}
            </ul>
          </div>

          <aside className="card order-summary">
            <h2 className="order-section-title">Summary</h2>
            <dl className="order-summary-list">
              <div>
                <dt>Items</dt>
                <dd>{units}</dd>
              </div>
              <div className="order-summary-total">
                <dt>Total paid</dt>
                <dd>{formatPrice(order.total)}</dd>
              </div>
              <div>
                <dt>Card</dt>
                <dd>Ending in {order.cardLast4}</dd>
              </div>
              <div>
                <dt>Delivery address</dt>
                <dd>{order.deliveryAddress}</dd>
              </div>
              {order.deliveredAt && (
                <div>
                  <dt>Delivered on</dt>
                  <dd>{formatOrderDate(order.deliveredAt)}</dd>
                </div>
              )}
            </dl>
            {order.invoice && <InvoiceButton invoice={order.invoice} />}
          </aside>
        </div>
      </div>
    </section>
  );
}
