// Sprint 4, SCRUM-119 (Murat): small pure helpers for prices and discounts (req 15, handbook 6.3, 7.7).
// Nothing here runs a query, so every function can be unit tested without a database.
import { formatTRY } from './invoicePdf.js';

// The price the customer pays: list price minus the discount, rounded to kuruş.
// It counts in whole kuruş, so 0.1 + 0.2 style rounding errors cannot happen.
export function discountedPrice(listPrice, discountPercent) {
  const kurus = Math.round(Number(listPrice) * 100);
  return Math.round((kurus * (100 - discountPercent)) / 100) / 100;
}

// The new pricing columns of a product. changes = { listPrice?, discountPercent? };
// what was not sent stays as it is, so a new list price keeps the running discount.
export function newPricing(product, changes) {
  const listPrice = changes.listPrice ?? Number(product.listPrice);
  const discountPercent = changes.discountPercent ?? product.discountPercent;
  return { listPrice, discountPercent, price: discountedPrice(listPrice, discountPercent) };
}

// Wishlist customers are told only about a bigger discount that really lowers the price.
// Saving the same discount again, a smaller one or removing it sends nothing.
export function isNewDiscount(before, after) {
  return after.discountPercent > before.discountPercent && after.price < Number(before.price);
}

// The email to one customer with the product in their wishlist.
export function discountEmail({ customer, product, clientUrl }) {
  return {
    to: customer.email,
    subject: `${product.discountPercent}% off: ${product.name} from your wishlist`,
    text:
      `Hi ${customer.name},\n\n` +
      `${product.name} from your wishlist is now ${product.discountPercent}% off.\n` +
      `New price: ${formatTRY(product.price)} (was ${formatTRY(product.listPrice)}).\n\n` +
      `See it here: ${clientUrl}/products/${product.id}\n\n` +
      `Crema & Co.`,
  };
}
