import { useEffect, useState } from 'react';
import { adminInvoicesApi } from '../../api/endpoints.js';
import { formatPrice } from '../../utils/format.js';
import { formatOrderDate } from '../../utils/orderDates.js';
import { downloadInvoicePdf } from '../../utils/invoicePdf.js';
import { openInvoicePdf } from '../../utils/openInvoicePdf.js';
import './InvoicesPage.css';

const ALL_DATES = { from: '', to: '' };
const RANGE_ERROR = 'The start date must not be after the end date';

function countText(count) {
  return `${count} ${count === 1 ? 'INVOICE' : 'INVOICES'}`;
}

function rangeText({ from, to }) {
  if (from && to) return `From ${formatOrderDate(from)} to ${formatOrderDate(to)}`;
  if (from) return `From ${formatOrderDate(from)}`;
  if (to) return `Until ${formatOrderDate(to)}`;
  return 'All dates';
}

function InvoiceRow({ invoice, opening, onOpen }) {
  return (
    <tr>
      <td className="admin-invoices-mono">{invoice.invoiceNumber}</td>
      <td className="admin-invoices-date">{formatOrderDate(invoice.createdAt)}</td>
      <td>
        {invoice.customer.name}
        <span className="admin-invoices-sub">{invoice.customer.email}</span>
      </td>
      <td className="admin-invoices-mono">#{invoice.orderId}</td>
      <td className="admin-invoices-total">{formatPrice(invoice.total)}</td>
      <td className="admin-invoices-action">
        <button
          type="button"
          className="btn btn-secondary admin-invoices-small"
          aria-label={`Open ${invoice.invoiceNumber}`}
          disabled={opening}
          onClick={onOpen}
        >
          {opening ? 'Opening…' : 'Open'}
        </button>
      </td>
    </tr>
  );
}

export default function InvoicesPage() {
  const [draft, setDraft] = useState(ALL_DATES);
  const [range, setRange] = useState(ALL_DATES);
  const [rangeError, setRangeError] = useState('');
  const [state, setState] = useState({ status: 'loading', invoices: [], error: '' });
  const [reloadCount, setReloadCount] = useState(0);
  const [openingId, setOpeningId] = useState(null);
  const [savingNumber, setSavingNumber] = useState(0);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let active = true;
    setState((current) => ({ ...current, status: 'loading' }));
    setActionError('');
    adminInvoicesApi
      .list(range)
      .then((data) => active && setState({ status: 'ready', invoices: data.invoices ?? [], error: '' }))
      .catch((err) => active && setState({ status: 'error', invoices: [], error: err.message }));
    return () => {
      active = false;
    };
  }, [range, reloadCount]);

  function changeDate(event) {
    const { name, value } = event.target;
    setDraft((current) => ({ ...current, [name]: value }));
    setRangeError('');
  }

  function showRange(event) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setRangeError(RANGE_ERROR);
      return;
    }
    setRange(draft);
  }

  function showAllDates() {
    setDraft(ALL_DATES);
    setRange(ALL_DATES);
    setRangeError('');
  }

  async function openInvoice(invoice) {
    setOpeningId(invoice.id);
    setActionError('');
    try {
      await openInvoicePdf(invoice);
    } catch (err) {
      setActionError(`${invoice.invoiceNumber}: ${err.message}`);
    } finally {
      setOpeningId(null);
    }
  }

  async function saveAll() {
    const { invoices } = state;
    setActionError('');
    for (const [index, invoice] of invoices.entries()) {
      setSavingNumber(index + 1);
      try {
        await downloadInvoicePdf(invoice);
      } catch (err) {
        setActionError(`Saved ${index} of ${invoices.length}. ${invoice.invoiceNumber}: ${err.message}`);
        break;
      }
    }
    setSavingNumber(0);
  }

  const ready = state.status === 'ready';
  const count = state.invoices.length;
  const filtered = Boolean(range.from || range.to);

  return (
    <div className="admin-invoices-page">
      <div className="admin-invoices-header">
        <div>
          <p className="eyebrow">Sales</p>
          <h2>
            All <em>invoices</em>
          </h2>
          <p className="muted admin-invoices-range">{rangeText(range)}</p>
        </div>
        {ready && <span className="admin-invoices-count">{countText(count)}</span>}
      </div>

      <form className="admin-invoices-tools" onSubmit={showRange} noValidate>
        <label className="field">
          <span className="field-label">From</span>
          <input
            type="date"
            name="from"
            className={`input${rangeError ? ' input-error' : ''}`}
            aria-invalid={rangeError ? true : undefined}
            aria-describedby={rangeError ? 'invoices-range-error' : undefined}
            value={draft.from}
            onChange={changeDate}
          />
        </label>
        <label className="field">
          <span className="field-label">To</span>
          <input
            type="date"
            name="to"
            className={`input${rangeError ? ' input-error' : ''}`}
            aria-invalid={rangeError ? true : undefined}
            aria-describedby={rangeError ? 'invoices-range-error' : undefined}
            value={draft.to}
            onChange={changeDate}
          />
        </label>
        <button type="submit" className="btn btn-secondary">
          Show invoices
        </button>
        {filtered && (
          <button type="button" className="btn btn-secondary" onClick={showAllDates}>
            All dates
          </button>
        )}
      </form>
      {rangeError && (
        <p id="invoices-range-error" className="field-error admin-invoices-error" role="alert">
          {rangeError}
        </p>
      )}

      {ready && count > 0 && (
        <div className="admin-invoices-actions">
          <button type="button" className="btn btn-secondary admin-invoices-small" onClick={() => window.print()}>
            Print all
          </button>
          <button
            type="button"
            className="btn btn-secondary admin-invoices-small"
            disabled={savingNumber > 0}
            onClick={saveAll}
          >
            {savingNumber > 0 ? `Saving ${savingNumber} of ${count}…` : 'Save all as PDF'}
          </button>
        </div>
      )}
      {actionError && (
        <p className="field-error admin-invoices-error" role="alert">
          {actionError}
        </p>
      )}

      {state.status === 'loading' && <p className="muted">Loading invoices…</p>}

      {state.status === 'error' && (
        <div className="empty-state admin-invoices-message">
          <h3>Could not load the invoices</h3>
          <p className="muted">{state.error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadCount((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {ready && count === 0 && (
        <div className="empty-state admin-invoices-message">
          <h3>No invoices</h3>
          <p className="muted">
            {filtered ? 'There are no invoices between these dates.' : 'Invoices show up here after the first order.'}
          </p>
        </div>
      )}

      {ready && count > 0 && (
        <div className="admin-invoices-table-wrap">
          <table className="admin-invoices-table">
            <thead>
              <tr>
                <th scope="col">Invoice</th>
                <th scope="col">Date</th>
                <th scope="col">Customer</th>
                <th scope="col">Order</th>
                <th scope="col">Total</th>
                <th scope="col" className="admin-invoices-action">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {state.invoices.map((invoice) => (
                <InvoiceRow
                  key={invoice.id}
                  invoice={invoice}
                  opening={openingId === invoice.id}
                  onOpen={() => openInvoice(invoice)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
