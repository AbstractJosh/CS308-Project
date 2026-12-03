import { describe, it, expect } from 'vitest';
import { homeFor, pageAfterLogin } from '../src/utils/roleHome.js';

// SCRUM-150: every role has its own start page.
describe('homeFor', () => {
  it.each([
    ['CUSTOMER', '/'],
    ['PRODUCT_MANAGER', '/admin/deliveries'],
    ['SALES_MANAGER', '/admin/pricing'],
    ['SUPPORT_AGENT', '/support'],
  ])('sends %s to %s', (role, path) => {
    expect(homeFor(role)).toBe(path);
  });

  it.each([['ADMIN'], [undefined], [null], ['']])('sends an unknown role (%s) to the home page', (role) => {
    expect(homeFor(role)).toBe('/');
  });
});

describe('pageAfterLogin', () => {
  it('uses the role home page when there is no redirect', () => {
    expect(pageAfterLogin('CUSTOMER', '/')).toBe('/');
    expect(pageAfterLogin('PRODUCT_MANAGER', '/')).toBe('/admin/deliveries');
    expect(pageAfterLogin('SUPPORT_AGENT', '/')).toBe('/support');
  });

  it('keeps a redirect the user may open', () => {
    expect(pageAfterLogin('CUSTOMER', '/checkout')).toBe('/checkout');
    expect(pageAfterLogin('CUSTOMER', '/cart')).toBe('/cart');
    expect(pageAfterLogin('PRODUCT_MANAGER', '/admin/products')).toBe('/admin/products');
    expect(pageAfterLogin('SALES_MANAGER', '/shop/coffee')).toBe('/shop/coffee');
  });

  it.each([
    ['PRODUCT_MANAGER', '/checkout', '/admin/deliveries'],
    ['SALES_MANAGER', '/cart', '/admin/pricing'],
    ['SUPPORT_AGENT', '/checkout?step=2', '/support'],
  ])('sends %s with redirect %s to %s instead', (role, redirect, path) => {
    expect(pageAfterLogin(role, redirect)).toBe(path);
  });

  it('does not treat pages that only start with the same letters as shopping pages', () => {
    expect(pageAfterLogin('SALES_MANAGER', '/cartography')).toBe('/cartography');
  });
});
