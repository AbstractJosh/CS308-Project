import { useEffect, useState } from 'react';
import { adminApi } from '../../api/endpoints.js';
import OrderStatusPill from '../../components/OrderStatusPill.jsx';
import { formatPrice } from '../../utils/format.js';
import './DeliveriesPage.css';

// /admin/deliveries: the product manager's delivery list (req 12). Owner: Neslihan (SCRUM-57).
// One row per order item, with the fields of handbook 8.3. SCRUM-60: the product manager moves
// an order forward (in transit, then delivered); delivered orders mark their rows completed.
const FILTERS = [
  { label: 'To deliver', completed: false },
  { label: 'Completed', completed: true },
  { label: 'All', completed: undefined },
];

// The one button each order status gets (handbook 7.5). Delivered and cancelled orders get none.
const NEXT_ACTION = {
  PROCESSING: { status: 'IN_TRANSIT', label: 'Mark in transit' },
  IN_TRANSIT: { status: 'DELIVERED', label: 'Mark delivered' },
};

const EMPTY_TEXT = {
  false: 'Nothing to deliver right now. New orders show up here.',
  true: 'No completed deliveries yet.',
  undefined: 'No deliveries yet. They are created when a customer places an order.',
};

// One card per order (look sample, page 3): the rows of an order, in the order the API sent them.
function groupByOrder(deliveries) {
  const orders = new Map();
  for (const delivery of deliveries) {
    if (!orders.has(delivery.orderId)) orders.set(delivery.orderId, []);
    orders.get(delivery.orderId).push(delivery);
  }
  return [...orders.values()];
}

export default function DeliveriesPage() {
  const [filter, setFilter] = useState(FILTERS[0]);
  const [state, setState] = useState({ status: 'loading', deliveries: [], error: '' });
  const [reloadCount, setReloadCount] = useState(0);
  const [moving, setMoving] = useState(null); // order id being moved, so its buttons wait
  const [moveError, setMoveError] = useState('');

  // One order can have several rows; the button moves the whole order, then the list reloads.
  async function moveOrder(orderId, status) {
    setMoving(orderId);
    setMoveError('');
    try {
      await adminApi.updateOrderStatus(orderId, status);
      setReloadCount((n) => n + 1);
    } catch (err) {
      setMoveError(`Order #${orderId}: ${err.message}`);
    } finally {
      setMoving(null);
    }
  }

  useEffect(() => {
    let active = true; // ignore an old answer if the filter changed meanwhile
    setState((current) => ({ ...current, status: 'loading' }));
    adminApi
      .deliveries(filter.completed)
      .then((data) => active && setState({ status: 'ready', deliveries: data.deliveries ?? [], error: '' }))
      .catch((err) => active && setState({ status: 'error', deliveries: [], error: err.message }));
    return () => {
      active = false;
    };
  }, [filter, reloadCount]);

  return (
    <div className="deliveries-page">
      <p className="eyebrow">Delivery department</p>
      <h2>
        Delivery <em>list</em>
      </h2>

      <div className="deliveries-filters" role="group" aria-label="Show deliveries">
        {FILTERS.map((option) => (
          <button
            key={option.label}
            type="button"
            className={`deliveries-filter${option === filter ? ' active' : ''}`}
            aria-pressed={option === filter}
            onClick={() => setFilter(option)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {moveError && (
        <p className="deliveries-move-error" role="alert">
          {moveError}
        </p>
      )}

      {state.status === 'loading' && <p className="muted">Loading deliveries…</p>}

      {state.status === 'error' && (
        <div className="empty-state deliveries-message">
          <h3>Could not load the deliveries</h3>
          <p className="muted">{state.error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadCount((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'ready' && state.deliveries.length === 0 && (
        <div className="empty-state deliveries-message">
          <h3>No deliveries</h3>
          <p className="muted">{EMPTY_TEXT[String(filter.completed)]}</p>
        </div>
      )}

      {state.status === 'ready' && state.deliveries.length > 0 && (
        <div className="deliveries-orders">
          {groupByOrder(state.deliveries).map(([first, ...rest]) => {
            const next = NEXT_ACTION[first.orderStatus];
            return (
              <article key={first.orderId} className="card delivery-order">
                <header className="delivery-order-head">
                  <div>
                    <h3 className="delivery-order-title">Order #{first.orderId}</h3>
                    <p className="muted delivery-order-who">
                      <span>Customer #{first.customerId}</span>, <span>{first.deliveryAddress}</span>
                    </p>
                  </div>
                  <div className="delivery-order-actions">
                    <OrderStatusPill status={first.orderStatus} />
                    {next && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm deliveries-action"
                        disabled={moving === first.orderId}
                        aria-label={`${next.label}: order #${first.orderId}`}
                        onClick={() => moveOrder(first.orderId, next.status)}
                      >
                        {moving === first.orderId ? 'Saving…' : next.label}
                      </button>
                    )}
                  </div>
                </header>
                <div className="deliveries-table-wrap">
                  <table className="deliveries-table">
                    <thead>
                      <tr>
                        <th scope="col">Delivery</th>
                        <th scope="col">Product</th>
                        <th scope="col" className="deliveries-num">
                          Qty
                        </th>
                        <th scope="col" className="deliveries-num">
                          Total
                        </th>
                        <th scope="col">Completed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[first, ...rest].map((delivery) => (
                        <tr key={delivery.id}>
                          <td className="mono">#{delivery.id}</td>
                          <td>
                            {delivery.productName}
                            <span className="deliveries-sub mono">Product #{delivery.productId}</span>
                          </td>
                          <td className="deliveries-num">{delivery.quantity}</td>
                          <td className="deliveries-num">{formatPrice(delivery.totalPrice)}</td>
                          <td>{delivery.completed ? 'Yes' : 'No'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
