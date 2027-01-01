import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import ReportsPage from '../src/pages/admin/ReportsPage.jsx';
import { chartTicks } from '../src/pages/admin/ProfitChart.jsx';
import { addDays, countDays, todayInIstanbul } from '../src/pages/admin/reportDates.js';
import { adminReportsApi } from '../src/api/endpoints.js';
import { useAuth } from '../src/context/AuthContext.jsx';

vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: vi.fn(() => ({ user: null })) }));

const days = [
  { date: '2026-12-01', revenue: 1000, cost: 500, profit: 500 },
  { date: '2026-12-02', revenue: 0, cost: 0, profit: 0 },
  { date: '2026-12-03', revenue: 4000, cost: 1500.5, profit: 2499.5 },
];

let profit;

beforeEach(() => {
  profit = vi.spyOn(adminReportsApi, 'profit').mockResolvedValue({ days });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useAuth.mockReturnValue({ user: null });
});

const setDate = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const showReport = (user) => user.click(screen.getByRole('button', { name: 'Show report' }));
const totalOf = (label) => screen.getByText(label, { selector: 'dt' }).nextSibling.textContent;
const chart = () => screen.findByRole('img', { name: /Revenue and profit per day/ });

describe('Admin ReportsPage', () => {
  it('starts with the last 30 days and shows the totals', async () => {
    render(<ReportsPage />);
    await chart();
    const to = todayInIstanbul();
    expect(profit).toHaveBeenCalledWith({ from: addDays(to, -29), to });
    expect(totalOf('Revenue')).toBe('₺5,000.00');
    expect(totalOf('Cost')).toBe('₺2,000.50');
    expect(totalOf('Profit')).toBe('₺2,999.50');
  });

  it('asks for the report between the two dates', async () => {
    const user = userEvent.setup();
    render(<ReportsPage />);
    await chart();
    setDate('From', '2026-12-01');
    setDate('To', '2026-12-03');
    expect(profit).toHaveBeenCalledTimes(1);
    await showReport(user);
    expect(await screen.findByText('1 Dec 2026 to 3 Dec 2026')).toBeInTheDocument();
    expect(profit).toHaveBeenLastCalledWith({ from: '2026-12-01', to: '2026-12-03' });
  });

  it('reads the report from the profit API', async () => {
    profit.mockRestore();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ days }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<ReportsPage />);
    await chart();
    const to = todayInIstanbul();
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/admin/reports/profit?from=${addDays(to, -29)}&to=${to}`);
    expect(totalOf('Revenue')).toBe('₺5,000.00');
  });

  it.each([
    ['', '2026-12-03', 'Pick a start date and an end date'],
    ['2026-12-04', '2026-12-03', 'The start date must not be after the end date'],
    ['2025-12-01', '2026-12-03', 'Pick at most 366 days'],
  ])('does not ask for %s to %s', async (from, to, message) => {
    const user = userEvent.setup();
    render(<ReportsPage />);
    await chart();
    setDate('From', from);
    setDate('To', to);
    await showReport(user);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(profit).toHaveBeenCalledTimes(1);
  });

  it('calls the total a loss when it is below zero', async () => {
    profit.mockResolvedValue({ days: [{ date: '2026-12-01', revenue: -300, cost: 100, profit: -400 }] });
    render(<ReportsPage />);
    await chart();
    expect(totalOf('Loss')).toBe('-₺400.00');
    expect(screen.queryByText('Profit', { selector: 'dt' })).not.toBeInTheDocument();
  });

  it('draws one line for revenue and one for profit, with a legend', async () => {
    const { container } = render(<ReportsPage />);
    await chart();
    const lines = [...container.querySelectorAll('polyline')];
    expect(lines).toHaveLength(2);
    lines.forEach((line) => expect(line.getAttribute('points').split(' ')).toHaveLength(3));
    const legend = container.querySelector('figcaption');
    expect(within(legend).getByText('Revenue')).toBeInTheDocument();
    expect(within(legend).getByText('Profit')).toBeInTheDocument();
  });

  it('reads the chart day by day with the arrow keys', async () => {
    const user = userEvent.setup();
    render(<ReportsPage />);
    const svg = await chart();
    act(() => svg.focus());
    expect(await screen.findByRole('status')).toHaveTextContent('3 Dec 2026₺4,000.00 revenue₺2,499.50 profit');
    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('status')).toHaveTextContent('1 Dec 2026₺1,000.00 revenue₺500.00 profit');
    fireEvent.blur(svg);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('lists the same numbers in a table', async () => {
    render(<ReportsPage />);
    await chart();
    const row = screen.getByText('3 Dec 2026', { selector: 'td' }).closest('tr');
    expect([...row.cells].map((cell) => cell.textContent)).toEqual(['3 Dec 2026', '₺4,000.00', '₺1,500.50', '₺2,499.50']);
  });

  it('says when nothing was sold between the dates', async () => {
    profit.mockResolvedValue({ days: [days[1]] });
    render(<ReportsPage />);
    expect(await screen.findByText('There are no sales or refunds between these dates.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows the load error and tries again', async () => {
    const user = userEvent.setup();
    profit.mockRejectedValueOnce(new Error('Cannot reach the server right now.'));
    render(<ReportsPage />);
    expect(await screen.findByText('Cannot reach the server right now.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await chart()).toBeInTheDocument();
  });

  it.each([
    ['SALES_MANAGER', true],
    ['PRODUCT_MANAGER', false],
  ])('at /admin/reports, %s sees the page: %s', async (role, allowed) => {
    useAuth.mockReturnValue({ user: { id: 1, name: 'Staff', role } });
    render(
      <MemoryRouter initialEntries={['/admin/reports']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    );
    if (allowed) {
      expect(await screen.findByRole('heading', { name: 'Revenue and profit' })).toBeInTheDocument();
      expect(await chart()).toBeInTheDocument();
    } else {
      expect(screen.queryByRole('heading', { name: 'Revenue and profit' })).not.toBeInTheDocument();
    }
  });
});

describe('chartTicks', () => {
  it('gives round numbers that cover the values and always include zero', () => {
    expect(chartTicks([1000, 4000])).toEqual([0, 1000, 2000, 3000, 4000]);
    expect(chartTicks([-3000, 28000])).toEqual([-10000, 0, 10000, 20000, 30000]);
    expect(chartTicks([0])).toContain(0);
  });
});

describe('report dates', () => {
  it('uses the day in Istanbul and counts both ends', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T22:30:00.000Z'));
    expect(todayInIstanbul()).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(countDays('2026-12-01', '2026-12-31')).toBe(31);
  });
});
