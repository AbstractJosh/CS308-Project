import { useEffect, useState } from 'react';
import { formatPrice } from '../../utils/format.js';
import { formatOrderDate } from '../../utils/orderDates.js';
import ProfitChart from './ProfitChart.jsx';
import { addDays, countDays, todayInIstanbul } from './reportDates.js';
import { fakeReportsApi as reportsApi } from './ReportsPage.fakeData.js';
import './ReportsPage.css';

const MAX_DAYS = 366;

function lastThirtyDays() {
  const to = todayInIstanbul();
  return { from: addDays(to, -29), to };
}

function rangeProblem({ from, to }) {
  if (!from || !to) return 'Pick a start date and an end date';
  if (from > to) return 'The start date must not be after the end date';
  if (countDays(from, to) > MAX_DAYS) return `Pick at most ${MAX_DAYS} days`;
  return '';
}

function sumOf(days, key) {
  return days.reduce((sum, day) => sum + day[key], 0);
}

function Total({ label, value }) {
  return (
    <div className="admin-reports-total">
      <dt>{label}</dt>
      <dd>{formatPrice(value)}</dd>
    </div>
  );
}

export default function ReportsPage() {
  const [range, setRange] = useState(lastThirtyDays);
  const [draft, setDraft] = useState(range);
  const [rangeError, setRangeError] = useState('');
  const [state, setState] = useState({ status: 'loading', days: [], range, error: '' });
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let active = true;
    setState((current) => ({ ...current, status: 'loading' }));
    reportsApi
      .profit(range)
      .then((data) => active && setState({ status: 'ready', days: data.days ?? [], range, error: '' }))
      .catch((err) => active && setState({ status: 'error', days: [], range, error: err.message }));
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
    const problem = rangeProblem(draft);
    setRangeError(problem);
    if (!problem) setRange(draft);
  }

  const { days, status } = state;
  const profit = sumOf(days, 'profit');
  const hasSales = days.some((day) => day.revenue !== 0 || day.cost !== 0);

  return (
    <div className="admin-reports-page">
      <p className="eyebrow">Sales</p>
      <h2>
        Revenue and <em>profit</em>
      </h2>
      <p className="muted admin-reports-note">Sample data: these are not real sales until the report API is ready.</p>

      <form className="admin-reports-form" onSubmit={showRange} noValidate>
        {[
          ['from', 'From'],
          ['to', 'To'],
        ].map(([name, label]) => (
          <label className="field" key={name}>
            <span className="field-label">{label}</span>
            <input
              type="date"
              name={name}
              className={`input${rangeError ? ' input-error' : ''}`}
              aria-invalid={rangeError ? true : undefined}
              value={draft[name]}
              onChange={changeDate}
            />
          </label>
        ))}
        <button type="submit" className="btn btn-secondary">
          Show report
        </button>
      </form>
      {rangeError && (
        <p className="field-error admin-reports-error" role="alert">
          {rangeError}
        </p>
      )}

      {status === 'loading' && days.length === 0 && <p className="muted">Loading the report…</p>}

      {status === 'error' && (
        <div className="empty-state admin-reports-message">
          <h3>Could not load the report</h3>
          <p className="muted">{state.error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadCount((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {status === 'ready' && !hasSales && (
        <div className="empty-state admin-reports-message">
          <h3>No sales</h3>
          <p className="muted">There are no sales or refunds between these dates.</p>
        </div>
      )}

      {hasSales && (
        <div className={status === 'loading' ? 'admin-reports-old' : undefined} aria-busy={status === 'loading'}>
          <p className="muted admin-reports-range">
            {formatOrderDate(state.range.from)} to {formatOrderDate(state.range.to)}
          </p>
          <dl className="admin-reports-totals">
            <Total label="Revenue" value={sumOf(days, 'revenue')} />
            <Total label="Cost" value={sumOf(days, 'cost')} />
            <Total label={profit < 0 ? 'Loss' : 'Profit'} value={profit} />
          </dl>

          <ProfitChart days={days} />

          <details className="admin-reports-details">
            <summary>Show the numbers per day</summary>
            <div className="admin-reports-table-wrap">
              <table className="admin-reports-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Revenue</th>
                    <th scope="col">Cost</th>
                    <th scope="col">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((day) => (
                    <tr key={day.date}>
                      <td>{formatOrderDate(day.date)}</td>
                      <td>{formatPrice(day.revenue)}</td>
                      <td>{formatPrice(day.cost)}</td>
                      <td>{formatPrice(day.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
