// SCRUM-115 (Murat): the requirement 5 demo seed. A fake knex records what the seed writes,
// so no database is needed.
import { describe, it, expect } from 'vitest';
import { products as catalog } from '../../db/seeds/01_catalog_and_users.js';
import {
  DEMO_CUSTOMER_EMAIL,
  demoOrderItems,
  seed,
} from '../../db/seeds/02_demo_orders_and_reviews.js';

const customer = { id: 1, home_address: 'Sabancı University, Orta Mahalle, Tuzla, İstanbul' };

// Catalog rows as the database returns them: the demo products with their Appendix A prices.
const catalogRows = catalog.map((p, index) => ({
  id: index + 1,
  serial_number: p.serial_number,
  price: p.price.toFixed(2),
  cost: null,
}));

function fakeKnex({ withCustomer = true } = {}) {
  const inserts = {};
  const knex = (table) => {
    const builder = {
      where: () => builder,
      whereIn: (column, values) => {
        builder.values = values;
        return builder;
      },
      first: async () => (table === 'users' && withCustomer ? customer : undefined),
      select: async () => catalogRows.filter((row) => builder.values.includes(row.serial_number)),
      insert: (rows) => {
        inserts[table] = rows;
        const list = Array.isArray(rows) ? rows : [rows];
        const result = Promise.resolve();
        result.returning = async () =>
          table === 'orders'
            ? [{ id: 7 }]
            : list.map((row, i) => ({ id: 100 + i, product_id: row.product_id }));
        return result;
      },
    };
    return builder;
  };
  return { knex, inserts };
}

const productIdOf = (serial) => catalogRows.find((row) => row.serial_number === serial).id;

describe('demo seed data', () => {
  it('uses products that are in the catalog seed, at least two of them', () => {
    expect(demoOrderItems.length).toBeGreaterThanOrEqual(2);
    for (const item of demoOrderItems) {
      expect(catalog.some((p) => p.serial_number === item.serialNumber), item.serialNumber).toBe(true);
    }
  });

  it('has one approved and one pending comment, and one product left to rate live', () => {
    const statuses = demoOrderItems.map((item) => item.review?.commentStatus ?? null);
    expect(statuses.filter((s) => s === 'APPROVED')).toHaveLength(1);
    expect(statuses.filter((s) => s === 'PENDING')).toHaveLength(1);
    expect(statuses.filter((s) => s === null)).toHaveLength(1);
    for (const item of demoOrderItems.filter((i) => i.review)) {
      expect(item.review.rating).toBeGreaterThanOrEqual(1);
      expect(item.review.rating).toBeLessThanOrEqual(5);
      expect(item.review.comment.length).toBeLessThanOrEqual(1000);
    }
  });
});

describe('seed()', () => {
  it('gives the demo customer one DELIVERED order with the catalog prices', async () => {
    const { knex, inserts } = fakeKnex();
    await seed(knex);

    // Bambino Plus 49999 x1 + Turkish Coffee 279 x2 + Moka Express 1799 x1
    expect(inserts.orders).toMatchObject({
      user_id: 1,
      status: 'DELIVERED',
      total: 52356,
      delivery_address: customer.home_address,
      card_last4: '4242',
    });
    expect(inserts.orders.delivered_at).toBeInstanceOf(Date);
    expect(inserts.orders.delivered_at > inserts.orders.created_at).toBe(true);
    expect(inserts.order_items.map((row) => [row.quantity, row.unit_price, row.unit_cost])).toEqual([
      [1, 49999, 24999.5],
      [2, 279, 139.5],
      [1, 1799, 899.5],
    ]);
  });

  it('marks every delivery as completed and writes the payment and the invoice', async () => {
    const { knex, inserts } = fakeKnex();
    await seed(knex);

    expect(inserts.deliveries).toHaveLength(3);
    expect(inserts.deliveries.every((row) => row.completed === true && row.order_id === 7)).toBe(true);
    expect(inserts.payments).toMatchObject({ order_id: 7, status: 'APPROVED', amount: 52356, card_last4: '4242' });
    expect(inserts.payments.card_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(inserts.invoices).toMatchObject({ order_id: 7, invoice_number: 'INV-000007', total: 52356 });
  });

  it('writes the reviews on the delivered order items, one approved and one pending', async () => {
    const { knex, inserts } = fakeKnex();
    await seed(knex);

    expect(inserts.reviews.map((row) => [row.product_id, row.rating, row.comment_status])).toEqual([
      [productIdOf('CRM-EM-1005'), 5, 'APPROVED'],
      [productIdOf('CRM-CF-7004'), 4, 'PENDING'],
    ]);
    // Each review points to its own order item of the delivered order.
    const itemIdOf = Object.fromEntries(inserts.order_items.map((row, i) => [row.product_id, 100 + i]));
    for (const review of inserts.reviews) {
      expect(review.order_item_id).toBe(itemIdOf[review.product_id]);
      expect(review.user_id).toBe(1);
    }
  });

  it('stops with a clear message when the catalog seed has not run', async () => {
    const { knex } = fakeKnex({ withCustomer: false });
    await expect(seed(knex)).rejects.toThrow(`${DEMO_CUSTOMER_EMAIL} is missing: run 01_catalog_and_users first`);
  });
});
