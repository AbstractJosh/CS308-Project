import { describe, it, expect, vi, afterEach } from 'vitest';
import { api } from '../src/api/client.js';

// SCRUM-95: every failed request gives a message a user can read.
function respond(status, body) {
  return vi.fn().mockResolvedValue({
    ok: status < 400,
    status,
    json: body === undefined ? () => Promise.reject(new Error('not json')) : () => Promise.resolve(body),
  });
}

describe('api client error messages', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the error text from our API', async () => {
    vi.stubGlobal('fetch', respond(409, { error: 'Only 3 in stock' }));
    await expect(api('/cart/items', { method: 'POST', body: {} })).rejects.toMatchObject({
      message: 'Only 3 in stock',
      status: 409,
    });
  });

  it('says the server cannot be reached when a 500 has no error text (backend down)', async () => {
    vi.stubGlobal('fetch', respond(500));
    await expect(api('/products')).rejects.toMatchObject({
      message: 'Cannot reach the server right now. Please try again in a moment.',
      status: 500,
    });
  });

  it('treats 502, 503 and 504 without error text the same way', async () => {
    for (const status of [502, 503, 504]) {
      vi.stubGlobal('fetch', respond(status, {}));
      await expect(api('/products')).rejects.toMatchObject({ status });
      await expect(api('/products')).rejects.toThrow(/Cannot reach the server/);
    }
  });

  it('gives a readable message for a 4xx without error text', async () => {
    vi.stubGlobal('fetch', respond(418, {}));
    await expect(api('/products')).rejects.toThrow('Something went wrong (418). Please try again.');
  });

  it('says the server cannot be reached when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api('/products')).rejects.toMatchObject({
      message: 'Cannot reach the server right now. Please try again in a moment.',
      status: 0,
    });
  });

  it('never shows a bare "Request failed" status code', async () => {
    vi.stubGlobal('fetch', respond(500));
    await expect(api('/products')).rejects.not.toThrow(/Request failed/);
  });
});
