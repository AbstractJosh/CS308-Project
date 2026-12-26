// Sprint 4, SCRUM-119 (Murat): the sales manager sets prices and discounts (req 15).
// Contract: docs/API.md, "Prices and discounts for the sales manager".
import db from '../db/knex.js';
import { env } from '../config/env.js';
import { notFound } from '../utils/httpError.js';
import { discountEmail, isNewDiscount, newPricing } from '../utils/priceUtils.js';
import { findActiveProduct } from './adminCatalog.service.js';
import { sendMail } from './email.service.js';

// PATCH /admin/products/:id/price { listPrice?, discountPercent? }.
// -> { product, notified }; notified is how many wishlist customers were emailed.
export async function setPricing(id, changes) {
  const discounted = await db.transaction(async (trx) => {
    // The row is locked, so two managers saving at once cannot mix their prices, and a
    // checkout running now finishes with the old price before this one is saved.
    const before = await trx('products')
      .where({ id, is_active: true })
      .forUpdate()
      .first('id', 'price', 'list_price', 'discount_percent');
    if (!before) throw notFound('Product not found');

    const after = newPricing(before, changes);
    await trx('products').where({ id }).update({
      list_price: after.listPrice,
      discount_percent: after.discountPercent,
      price: after.price,
      updated_at: trx.fn.now(),
    });
    return isNewDiscount(before, after);
  });

  const product = await findActiveProduct(id);
  const notified = discounted ? await notifyWishlistCustomers(product) : 0;
  return { product, notified };
}

// Emails every customer who has the product in their wishlist, each in an own email, so nobody
// sees another customer's address. It runs after the commit and never throws: a failed
// email is logged and the new price stays (like the invoice email at checkout).
export async function notifyWishlistCustomers(product) {
  try {
    const customers = await db('wishlist_items as w')
      .join('users as u', 'u.id', 'w.user_id')
      .where('w.product_id', product.id)
      .orderBy('u.id', 'asc')
      .select('u.name', 'u.email');
    const results = await Promise.allSettled(
      customers.map((customer) => sendMail(discountEmail({ customer, product, clientUrl: env.clientUrl }))),
    );
    const failed = results.filter((result) => result.status === 'rejected');
    for (const { reason } of failed) {
      console.error(`Discount email for product ${product.id} was not sent: ${reason.message}`);
    }
    return results.length - failed.length;
  } catch (err) {
    console.error(`Wishlist customers of product ${product.id} were not notified: ${err.message}`);
    return 0;
  }
}
