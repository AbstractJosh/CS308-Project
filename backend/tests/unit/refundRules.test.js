// Sprint 4 (Luis, SCRUM-116, SCRUM-117): the pure refund helpers and the refund validator (req 16). No database.
import { describe, it, expect } from 'vitest';
import {
  REFUND_WINDOW_DAYS,
  newRefundRow,
  refundAmount,
  refundDeadline,
  refundApprovedEmail,
  refundProblem,
  toAdminRefund,
  toRefund,
} from '../../src/utils/refundUtils.js';
import {
  refundCreateSchema,
  refundDecisionSchema,
  refundListQuerySchema,
} from '../../src/utils/validators.js';

const DAY = 24 * 60 * 60 * 1000;
const deliveredAt = new Date('2026-12-01T12:00:00.000Z');
const daysAfterDelivery = (days) => new Date(deliveredAt.getTime() + days * DAY);
const delivered = { orderStatus: 'DELIVERED', deliveredAt, quantity: 2 };

describe('refundDeadline', () => {
  it('is 30 days after delivery', () => {
    expect(REFUND_WINDOW_DAYS).toBe(30);
    expect(refundDeadline(deliveredAt)).toEqual(new Date('2026-12-31T12:00:00.000Z'));
    expect(refundDeadline('2026-12-01T12:00:00.000Z')).toEqual(new Date('2026-12-31T12:00:00.000Z'));
  });

  it('is null when the order has no delivery time', () => {
    expect(refundDeadline(null)).toBeNull();
    expect(refundDeadline(undefined)).toBeNull();
    expect(refundDeadline('not a date')).toBeNull();
  });
});

describe('refundAmount', () => {
  it('is the unit price paid x quantity, rounded to cents', () => {
    expect(refundAmount('1299.90', 2)).toBe(2599.8);
    expect(refundAmount(0.1, 3)).toBe(0.3);
    expect(refundAmount('142999.00', 1)).toBe(142999);
  });
});

describe('refundProblem', () => {
  it('allows a delivered item inside the 30 days, up to the last moment', () => {
    expect(refundProblem(delivered, 1, daysAfterDelivery(1))).toBeNull();
    expect(refundProblem(delivered, 2, daysAfterDelivery(30))).toBeNull();
  });

  it('refuses an order that is not delivered yet, naming its status', () => {
    for (const orderStatus of ['PROCESSING', 'IN_TRANSIT', 'CANCELLED']) {
      expect(refundProblem({ ...delivered, orderStatus }, 1, daysAfterDelivery(1))).toBe(
        `This order is ${orderStatus}, so it cannot be refunded yet. Only delivered products can be returned`,
      );
    }
  });

  it('refuses after the 30 days and when the delivery time is missing', () => {
    const tooLate = 'Refunds are only possible within 30 days of delivery';
    expect(refundProblem(delivered, 1, new Date(daysAfterDelivery(30).getTime() + 1))).toBe(tooLate);
    expect(refundProblem({ ...delivered, deliveredAt: null }, 1, daysAfterDelivery(1))).toBe(tooLate);
  });

  it('refuses more units than were bought', () => {
    expect(refundProblem(delivered, 3, daysAfterDelivery(1))).toBe('You bought only 2 of this product');
  });
});

describe('newRefundRow', () => {
  it('starts PENDING with the amount paid for the returned units', () => {
    expect(newRefundRow({ userId: 7, orderItemId: 41, quantity: 2, unitPrice: '1299.90' })).toEqual({
      order_item_id: 41,
      user_id: 7,
      quantity: 2,
      amount: 2599.8,
      status: 'PENDING',
    });
  });
});

describe('toRefund', () => {
  it('builds the Refund shape, with numbers for quantity and amount', () => {
    const row = {
      id: 5,
      orderId: 12,
      orderItemId: 41,
      productId: 3,
      productName: 'Bialetti Moka Express',
      quantity: 1,
      amount: '1299.90',
      status: 'PENDING',
      createdAt: '2026-12-10T10:00:00.000Z',
      decidedAt: null,
    };
    expect(toRefund(row)).toEqual({ ...row, amount: 1299.9 });
  });

  it('sends null, not undefined, for a request without a decision', () => {
    expect(toRefund({ id: 5, quantity: 1, amount: '1', status: 'PENDING' }).decidedAt).toBeNull();
  });
});

describe('refundCreateSchema', () => {
  it('takes an order item id and an optional quantity', () => {
    expect(refundCreateSchema.parse({ orderItemId: 41 })).toEqual({ orderItemId: 41 });
    expect(refundCreateSchema.parse({ orderItemId: 41, quantity: 2 })).toEqual({ orderItemId: 41, quantity: 2 });
  });

  it('refuses a missing, text or negative order item id', () => {
    for (const body of [{}, { orderItemId: '41' }, { orderItemId: -1 }, { orderItemId: 1.5 }]) {
      const result = refundCreateSchema.safeParse(body);
      expect(result.success).toBe(false);
      expect(result.error.issues[0].message).toBe('Choose the product to return');
    }
  });

  it('refuses a quantity outside 1 to 99', () => {
    for (const quantity of [0, 100, 1.5, '2']) {
      const result = refundCreateSchema.safeParse({ orderItemId: 41, quantity });
      expect(result.success).toBe(false);
      expect(result.error.issues[0].message).toBe('Quantity must be a whole number from 1 to 99');
    }
  });
});

// ----- SCRUM-117 -----

const adminRow = {
  id: 5,
  orderId: 12,
  orderItemId: 41,
  productId: 3,
  productName: 'Bialetti Moka Express',
  quantity: 2,
  amount: '2599.80',
  status: 'APPROVED',
  createdAt: '2026-12-10T10:00:00.000Z',
  decidedAt: '2026-12-11T09:00:00.000Z',
  customerName: 'Demo Customer',
  customerEmail: 'customer@crema.com',
  cardLast4: '4242',
};

describe('toAdminRefund', () => {
  it('adds the customer to the Refund shape and leaves the card out', () => {
    const refund = toAdminRefund(adminRow);
    expect(refund).toMatchObject({ id: 5, amount: 2599.8, customerName: 'Demo Customer', customerEmail: 'customer@crema.com' });
    expect(refund).not.toHaveProperty('cardLast4');
  });
});

describe('refundApprovedEmail', () => {
  it('tells the customer the amount, the product and the card the money goes to', () => {
    const email = refundApprovedEmail(adminRow);
    expect(email.to).toBe('customer@crema.com');
    expect(email.subject).toBe('Your Crema & Co. refund of ₺2,599.80 was approved');
    expect(email.text).toContain('Hi Demo Customer');
    expect(email.text).toContain('2 x Bialetti Moka Express from order #12');
    expect(email.text).toContain('₺2,599.80 is refunded to your card ending in 4242');
  });
});

describe('refund admin schemas', () => {
  it('lets the list be narrowed by a known status only', () => {
    expect(refundListQuerySchema.parse({})).toEqual({});
    expect(refundListQuerySchema.parse({ status: 'PENDING' })).toEqual({ status: 'PENDING' });
    expect(refundListQuerySchema.safeParse({ status: 'pending' }).success).toBe(false);
  });

  it('takes APPROVED or REJECTED as the decision, nothing else', () => {
    expect(refundDecisionSchema.parse({ status: 'APPROVED' })).toEqual({ status: 'APPROVED' });
    expect(refundDecisionSchema.parse({ status: 'REJECTED' })).toEqual({ status: 'REJECTED' });
    for (const body of [{}, { status: 'PENDING' }, { status: 'approved' }]) {
      const result = refundDecisionSchema.safeParse(body);
      expect(result.success).toBe(false);
      expect(result.error.issues[0].message).toBe('Status must be APPROVED or REJECTED');
    }
  });
});
