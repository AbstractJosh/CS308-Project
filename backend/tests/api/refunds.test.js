import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { signToken } from '../../src/utils/jwt.js';
import * as refundService from '../../src/services/refund.service.js';
import { badRequest, conflict, notFound } from '../../src/utils/httpError.js';

// Sprint 4 (Luis, SCRUM-116): the service is mocked, so these tests check only the routes:
// paths, the login and role checks, validation, status codes and the answer shapes.
vi.mock('../../src/services/refund.service.js', () => ({
  createRefund: vi.fn(),
  listMyRefunds: vi.fn(),
}));

const tokenFor = (id, role) => ({ Authorization: `Bearer ${signToken({ id, role })}` });
const customer = tokenFor(7, 'CUSTOMER');
const staff = ['SALES_MANAGER', 'PRODUCT_MANAGER', 'SUPPORT_AGENT'].map((role) => tokenFor(2, role));

const refund = {
  id: 5,
  orderId: 12,
  orderItemId: 41,
  productId: 3,
  productName: 'Bialetti Moka Express',
  quantity: 1,
  amount: 1299.9,
  status: 'PENDING',
  createdAt: '2026-12-10T10:00:00.000Z',
  decidedAt: null,
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST /api/refunds', () => {
  it('answers 201 { refund } and passes the customer and the body to the service', async () => {
    refundService.createRefund.mockResolvedValue(refund);
    const res = await request(app).post('/api/refunds').set(customer).send({ orderItemId: 41, quantity: 1 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ refund });
    expect(refundService.createRefund).toHaveBeenCalledWith(7, { orderItemId: 41, quantity: 1 });
  });

  it('needs a login (401) and the customer role (403)', async () => {
    expect((await request(app).post('/api/refunds').send({ orderItemId: 41 })).status).toBe(401);
    for (const token of staff) {
      expect((await request(app).post('/api/refunds').set(token).send({ orderItemId: 41 })).status).toBe(403);
    }
    expect(refundService.createRefund).not.toHaveBeenCalled();
  });

  it('answers 400 with details for a bad body, before the service', async () => {
    const res = await request(app).post('/api/refunds').set(customer).send({ orderItemId: 'x', quantity: 0 });
    expect(res.status).toBe(400);
    expect(res.body.details.map((d) => d.field).sort()).toEqual(['orderItemId', 'quantity']);
    expect(refundService.createRefund).not.toHaveBeenCalled();
  });

  it('passes the rule errors of the service through', async () => {
    const cases = [
      [badRequest('Refunds are only possible within 30 days of delivery'), 400],
      [notFound('Order item not found'), 404],
      [conflict('A refund was already requested for this product'), 409],
    ];
    for (const [error, status] of cases) {
      refundService.createRefund.mockRejectedValueOnce(error);
      const res = await request(app).post('/api/refunds').set(customer).send({ orderItemId: 41 });
      expect(res.status).toBe(status);
      expect(res.body.error).toBe(error.message);
    }
  });
});

describe('GET /api/refunds', () => {
  it("answers 200 { refunds } with the customer's own requests", async () => {
    refundService.listMyRefunds.mockResolvedValue([refund]);
    const res = await request(app).get('/api/refunds').set(customer);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ refunds: [refund] });
    expect(refundService.listMyRefunds).toHaveBeenCalledWith(7);
  });

  it('needs a login (401) and the customer role (403)', async () => {
    expect((await request(app).get('/api/refunds')).status).toBe(401);
    expect((await request(app).get('/api/refunds').set(staff[0])).status).toBe(403);
    expect(refundService.listMyRefunds).not.toHaveBeenCalled();
  });
});
