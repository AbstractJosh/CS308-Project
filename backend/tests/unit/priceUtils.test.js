// SCRUM-122 (Murat): the price rules of SCRUM-119 (req 15). Pure functions, no database.
import { describe, it, expect } from 'vitest';
import { discountedPrice, discountEmail, isNewDiscount, newPricing } from '../../src/utils/priceUtils.js';
import { pricingFromForm } from '../../src/services/adminCatalog.service.js';

describe('discountedPrice', () => {
  it.each([
    [1000, 20, 800],
    [49999, 20, 39999.2],
    [99.99, 15, 84.99], // 84.9915
    [0.3, 10, 0.27], // a plain float gives 0.27000000000000002
    [1299.9, 0, 1299.9],
    [1000, 99, 10],
  ])('%s with %s%% off is %s', (listPrice, percent, price) => {
    expect(discountedPrice(listPrice, percent)).toBe(price);
  });
});

describe('newPricing', () => {
  // The way the database answers: DECIMAL as text.
  const product = { price: '800.00', listPrice: '1000.00', discountPercent: 20 };

  it('counts a new discount from the list price, not from the discounted price', () => {
    expect(newPricing(product, { discountPercent: 50 })).toEqual({ listPrice: 1000, discountPercent: 50, price: 500 });
  });

  it('0 brings the list price back', () => {
    expect(newPricing(product, { discountPercent: 0 }).price).toBe(1000);
  });

  it('a new list price keeps the running discount', () => {
    expect(newPricing(product, { listPrice: 2000 })).toEqual({ listPrice: 2000, discountPercent: 20, price: 1600 });
  });
});

describe('isNewDiscount', () => {
  const before = { price: '800.00', discountPercent: 20 };

  it.each([
    ['a bigger discount', { price: 700, discountPercent: 30 }, true],
    ['the same discount again', { price: 800, discountPercent: 20 }, false],
    ['a smaller discount', { price: 900, discountPercent: 10 }, false],
    ['a bigger discount on a raised list price', { price: 1400, discountPercent: 30 }, false],
    ['only a lower list price', { price: 700, discountPercent: 20 }, false],
  ])('%s: %o -> %s', (_name, after, expected) => {
    expect(isNewDiscount(before, after)).toBe(expected);
  });
});

describe('discountEmail', () => {
  it('has the product, both prices, the discount and a link', () => {
    const email = discountEmail({
      customer: { name: 'Ayşe', email: 'ayse@example.com' },
      product: { id: 5, name: 'Moka Pot', price: 800, listPrice: 1000, discountPercent: 20 },
      clientUrl: 'http://localhost:5173',
    });
    expect(email.to).toBe('ayse@example.com');
    expect(email.subject).toBe('20% off: Moka Pot from your wishlist');
    expect(email.text).toContain('Hi Ayşe');
    expect(email.text).toContain('800.00');
    expect(email.text).toContain('1,000.00');
    expect(email.text).toContain('http://localhost:5173/products/5');
  });
});

describe('pricingFromForm (the product manager edits a product)', () => {
  it('an unchanged price is left out, so a running discount stays', () => {
    expect(pricingFromForm(800, { price: 800 })).toEqual({});
    expect(pricingFromForm(undefined, { price: 800 })).toEqual({});
  });

  it('a new price is a new list price without a discount', () => {
    expect(pricingFromForm(900, { price: 800 })).toEqual({ price: 900, listPrice: 900, discountPercent: 0 });
  });
});
