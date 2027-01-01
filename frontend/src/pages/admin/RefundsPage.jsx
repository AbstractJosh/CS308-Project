import { useEffect, useState } from 'react';
import { adminRefundsApi } from '../../api/endpoints.js';
import { formatPrice } from '../../utils/format.js';
import { formatOrderDate } from '../../utils/orderDates.js';
import './RefundsPage.css';

// Refund requests, route /admin/refunds, only for the sales manager (req 16). Owner: Sezin (SCRUM-168).
// Uses Luis's routes (SCRUM-117, docs/API.md "Refunds"). Only a PENDING request can be decided and the
// decision is final, so Approve and Reject ask once more first. Approving puts the units back into stock
// and emails the customer; a failed email does not undo the approval, so the page says it (emailSent).
const FILTERS = [
  { label: 'Pending', status: 'PENDING', empty: 'No refund requests are waiting for a decision.' },
  { label: 'Approved', status: 'APPROVED', empty: 'No refunds have been approved yet.' },
  { label: 'Rejected', status: 'REJECTED', empty: 'No refunds have been rejected.' },
];

const STATUS_PILLS = {
  PENDING: { label: 'Pending', className: 'status-processing' },
  APPROVED: { label: 'Approved', className: 'status-delivered' },
  REJECTED: { label: 'Rejected', className: 'status-cancelled' },
};

// What the page says after a decision.
function decidedText({ refund, emailSent }) {
  if (refund.status !== 'APPROVED') {
    return `Refund request #${refund.id} was rejected. No email is sent for a rejection.`;
  }
  const approved = `Refund request #${refund.id} was approved: ${formatPrice(refund.amount)} for ${refund.customerName}.`;
  return emailSent
    ? `${approved} The customer got an email at ${refund.customerEmail}.`
    : `${approved} The email to ${refund.customerEmail} could not be sent, so please tell the customer yourself.`;
}

export default function RefundsPage() {
  const [filter, setFilter] = useState(FILTERS[0]);
  const [state, setState] = useState({ status: 'loading', refunds: [], error: '' });
  const [reloadCount, setReloadCount] = useState(0);
  const [asking, setAsking] = useState(null); // the open confirm step: { id, status }
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [decideError, setDecideError] = useState('');

  useEffect(() => {
    let active = true;
    setState({ status: 'loading', refunds: [], error: '' });
    adminRefundsApi
      .list(filter.status)
      .then(({ refunds }) => active && setState({ status: 'ready', refunds, error: '' }))
      .catch((err) => active && setState({ status: 'error', refunds: [], error: err.message }));
    return () => {
      active = false;
    };
  }, [filter, reloadCount]);

  function chooseFilter(option) {
    setFilter(option);
    setAsking(null);
    setNotice('');
    setDecideError('');
  }

  function ask(refund, status) {
    setAsking({ id: refund.id, status });
    setNotice('');
    setDecideError('');
  }

  async function decide() {
    const { id, status } = asking;
    setSending(true);
    setDecideError('');
    try {
      setNotice(decidedText(await adminRefundsApi.decide(id, status)));
      setAsking(null);
      setReloadCount((n) => n + 1);
    } catch (err) {
      setDecideError(`Refund request #${id}: ${err.message}`);
      // 400 or 404: the list is old, for example another manager decided first. Load it again.
      // Any other error (no connection) keeps the confirm step open, so it can be sent again.
      if (err.status === 400 || err.status === 404) {
        setAsking(null);
        setReloadCount((n) => n + 1);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="admin-refunds-page">
      <p className="eyebrow">Returns</p>
      <h2>
        Refund <em>requests</em>
      </h2>

      <div className="admin-refunds-filters" role="group" aria-label="Show refund requests">
        {FILTERS.map((option) => (
          <button
            key={option.status}
            type="button"
            className={`admin-refunds-filter${option === filter ? ' active' : ''}`}
            aria-pressed={option === filter}
            disabled={sending}
            onClick={() => chooseFilter(option)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {notice && (
        <p className="admin-refunds-notice" role="status">
          {notice}
        </p>
      )}
      {decideError && (
        <p className="field-error admin-refunds-notice" role="alert">
          {decideError}
        </p>
      )}

      {state.status === 'loading' && <p className="muted">Loading refund requests…</p>}

      {state.status === 'error' && (
        <div className="empty-state admin-refunds-message">
          <h3>Could not load the refund requests</h3>
          <p className="muted">{state.error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadCount((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'ready' && state.refunds.length === 0 && (
        <div className="empty-state admin-refunds-message">
          <h3>No refund requests</h3>
          <p className="muted">{filter.empty}</p>
        </div>
      )}

      {state.status === 'ready' && state.refunds.length > 0 && (
        <div className="admin-refunds-table-wrap">
          <table className="admin-refunds-table">
            <thead>
              <tr>
                <th scope="col">Request</th>
                <th scope="col">Customer</th>
                <th scope="col">Product</th>
                <th scope="col">Qty</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
                {filter.status === 'PENDING' && <th scope="col">Decision</th>}
              </tr>
            </thead>
            <tbody>
              {state.refunds.map((refund) => (
                <RefundRow
                  key={refund.id}
                  refund={refund}
                  showDecision={filter.status === 'PENDING'}
                  asking={asking?.id === refund.id ? asking.status : null}
                  sending={sending}
                  onAsk={(status) => ask(refund, status)}
                  onConfirm={decide}
                  onCancel={() => {
                    setAsking(null);
                    setDecideError('');
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RefundRow({ refund, showDecision, asking, sending, onAsk, onConfirm, onCancel }) {
  const pill = STATUS_PILLS[refund.status] ?? { label: refund.status, className: '' };
  return (
    <tr>
      <td className="admin-refunds-nowrap">
        #{refund.id}
        <span className="admin-refunds-sub">Order #{refund.orderId}</span>
        <span className="admin-refunds-sub">{formatOrderDate(refund.createdAt)}</span>
      </td>
      <td>
        {refund.customerName}
        <span className="admin-refunds-sub">{refund.customerEmail}</span>
      </td>
      <td className="admin-refunds-product">{refund.productName}</td>
      <td>{refund.quantity}</td>
      <td className="admin-refunds-nowrap">{formatPrice(refund.amount)}</td>
      <td className="admin-refunds-nowrap">
        <span className={`status-pill ${pill.className}`.trim()}>{pill.label}</span>
        {refund.decidedAt && <span className="admin-refunds-sub">{formatOrderDate(refund.decidedAt)}</span>}
      </td>
      {showDecision && (
        <td>
          {asking ? (
            <Confirm refund={refund} status={asking} sending={sending} onConfirm={onConfirm} onCancel={onCancel} />
          ) : (
            <div className="admin-refunds-actions">
              <button
                type="button"
                className="btn btn-secondary admin-refunds-small"
                aria-label={`Approve refund request #${refund.id}`}
                disabled={sending}
                onClick={() => onAsk('APPROVED')}
              >
                Approve
              </button>
              <button
                type="button"
                className="btn btn-secondary admin-refunds-small"
                aria-label={`Reject refund request #${refund.id}`}
                disabled={sending}
                onClick={() => onAsk('REJECTED')}
              >
                Reject
              </button>
            </div>
          )}
        </td>
      )}
    </tr>
  );
}

function Confirm({ refund, status, sending, onConfirm, onCancel }) {
  const approve = status === 'APPROVED';
  return (
    <div role="group" aria-label={`Confirm refund request #${refund.id}`}>
      <p className="admin-refunds-question">
        {approve ? `Refund ${formatPrice(refund.amount)}?` : 'Reject this request?'} This is final.
      </p>
      <div className="admin-refunds-actions">
        <button type="button" className="btn btn-primary admin-refunds-small" disabled={sending} onClick={onConfirm}>
          {sending ? 'Sending…' : approve ? 'Yes, approve' : 'Yes, reject'}
        </button>
        <button type="button" className="btn btn-secondary admin-refunds-small" disabled={sending} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
