import { useEffect, useRef, useState } from 'react';
import { formatPrice } from '../../utils/format.js';
import { formatOrderDate } from '../../utils/orderDates.js';

const HEIGHT = 320;
const PAD = { top: 16, right: 24, bottom: 32, left: 64 };
const DEFAULT_WIDTH = 800;
const DATE_LABEL_WIDTH = 110;

const compactFormatter = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const shortDateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Istanbul' });

function compactPrice(value) {
  return `${value < 0 ? '-' : ''}₺${compactFormatter.format(Math.abs(value))}`;
}

export function chartTicks(values) {
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const rough = (max - min || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((n) => n * power >= rough) * power;
  const ticks = [];
  for (let n = Math.floor(min / step); n <= Math.ceil(max / step); n += 1) ticks.push(n * step);
  return ticks;
}

function dateIndexes(count, width) {
  const last = count - 1;
  if (last === 0) return [0];
  const parts = Math.min(last, Math.max(1, Math.floor(width / DATE_LABEL_WIDTH)));
  return Array.from({ length: parts + 1 }, (_, i) => Math.round((i * last) / parts));
}

function useWidth(ref) {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

export default function ProfitChart({ days }) {
  const boxRef = useRef(null);
  const width = useWidth(boxRef);
  const [activeIndex, setActiveIndex] = useState(null);

  const last = days.length - 1;
  const ticks = chartTicks(days.flatMap((day) => [day.revenue, day.profit]));
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const plotWidth = width - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index) => PAD.left + (last === 0 ? plotWidth / 2 : (index / last) * plotWidth);
  const y = (value) => PAD.top + ((high - value) / (high - low)) * plotHeight;
  const points = (key) => days.map((day, index) => `${x(index)},${y(day[key])}`).join(' ');

  const index = activeIndex === null ? null : Math.min(activeIndex, last);
  const active = index === null ? null : days[index];
  const dots = index ?? last;

  function moveTo(event) {
    const left = event.clientX - boxRef.current.getBoundingClientRect().left;
    const nearest = Math.round(((left - PAD.left) / plotWidth) * last);
    setActiveIndex(Math.min(last, Math.max(0, nearest)));
  }

  function moveWithKeys(event) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setActiveIndex(Math.min(last, Math.max(0, (index ?? last) + step)));
  }

  return (
    <figure className="admin-reports-chart">
      <figcaption className="admin-reports-legend">
        <span className="admin-reports-key admin-reports-key-revenue">Revenue</span>
        <span className="admin-reports-key admin-reports-key-profit">Profit</span>
      </figcaption>
      <div className="admin-reports-plot" ref={boxRef}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label="Revenue and profit per day. Use the left and right arrow keys to read each day."
          onPointerMove={moveTo}
          onPointerDown={moveTo}
          onPointerLeave={() => setActiveIndex(null)}
          onFocus={() => setActiveIndex((current) => current ?? last)}
          onBlur={() => setActiveIndex(null)}
          onKeyDown={moveWithKeys}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                className={tick === 0 ? 'admin-reports-zero' : 'admin-reports-grid'}
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text className="admin-reports-axis" x={PAD.left - 10} y={y(tick) + 4} textAnchor="end">
                {compactPrice(tick)}
              </text>
            </g>
          ))}
          {dateIndexes(days.length, plotWidth).map((i) => (
            <text key={i} className="admin-reports-axis" x={x(i)} y={HEIGHT - 8} textAnchor="middle">
              {shortDateFormatter.format(new Date(days[i].date))}
            </text>
          ))}
          {active && (
            <line className="admin-reports-cross" x1={x(index)} x2={x(index)} y1={PAD.top} y2={PAD.top + plotHeight} />
          )}
          <polyline className="admin-reports-line admin-reports-line-revenue" points={points('revenue')} />
          <polyline className="admin-reports-line admin-reports-line-profit" points={points('profit')} />
          <circle className="admin-reports-dot admin-reports-dot-revenue" cx={x(dots)} cy={y(days[dots].revenue)} r="5" />
          <circle className="admin-reports-dot admin-reports-dot-profit" cx={x(dots)} cy={y(days[dots].profit)} r="5" />
        </svg>
        {active && (
          <div
            className={`admin-reports-tip${x(index) > width / 2 ? ' is-left' : ''}`}
            style={{ left: x(index) }}
            role="status"
          >
            <span className="admin-reports-tip-date">{formatOrderDate(active.date)}</span>
            <span className="admin-reports-key admin-reports-key-revenue">
              <strong>{formatPrice(active.revenue)}</strong> revenue
            </span>
            <span className="admin-reports-key admin-reports-key-profit">
              <strong>{formatPrice(active.profit)}</strong> profit
            </span>
          </div>
        )}
      </div>
    </figure>
  );
}
