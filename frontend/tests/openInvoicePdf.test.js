import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { openInvoicePdf } from '../src/utils/openInvoicePdf.js';
import { tokenStore } from '../src/api/client.js';

const invoice = { id: 7, invoiceNumber: 'INV-000007' };
let tab;

beforeEach(() => {
  tab = { location: { href: '' }, close: vi.fn() };
  vi.stubGlobal('open', vi.fn(() => tab));
  URL.createObjectURL = vi.fn(() => 'blob:invoice');
  URL.revokeObjectURL = vi.fn();
  tokenStore.set('saved-token');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  tokenStore.clear();
});

describe('openInvoicePdf', () => {
  it('fetches the PDF with the token and shows it in the new tab', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(['%PDF'])) });
    vi.stubGlobal('fetch', fetchMock);
    await openInvoicePdf(invoice);
    expect(fetchMock).toHaveBeenCalledWith('/api/invoices/7/pdf', { headers: { Authorization: 'Bearer saved-token' } });
    expect(tab.location.href).toBe('blob:invoice');
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:invoice');
  });

  it('closes the tab and gives the reason when the API says no', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: () => Promise.resolve({ error: 'Invoice not found' }) })
    );
    await expect(openInvoicePdf(invoice)).rejects.toThrow('Invoice not found');
    expect(tab.close).toHaveBeenCalled();
  });

  it('says when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(openInvoicePdf(invoice)).rejects.toThrow('Cannot reach the server');
    expect(tab.close).toHaveBeenCalled();
  });

  it('asks to allow pop-ups when the browser blocks the tab', async () => {
    window.open.mockReturnValue(null);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(openInvoicePdf(invoice)).rejects.toThrow('Allow pop-ups');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
