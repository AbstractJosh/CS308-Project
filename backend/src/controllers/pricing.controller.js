// Sprint 4, SCRUM-119 (Murat): the sales manager's prices and discounts.
import * as pricingService from '../services/pricing.service.js';

// PATCH /admin/products/:id/price -> 200 { product, notified }.
export async function setPricing(req, res, next) {
  try {
    res.json(await pricingService.setPricing(req.params.id, req.body));
  } catch (err) {
    next(err);
  }
}
