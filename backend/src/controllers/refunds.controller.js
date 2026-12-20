// Sprint 4 (Luis, SCRUM-116, SCRUM-117): reads the request, calls one refund service function, sends the answer.
import * as refundService from '../services/refund.service.js';

// POST /refunds. Runs after requireAuth, requireRole('CUSTOMER') and the body check.
export async function create(req, res, next) {
  try {
    const refund = await refundService.createRefund(req.user.id, req.body);
    res.status(201).json({ refund });
  } catch (err) {
    next(err);
  }
}

// GET /refunds. Runs after requireAuth and requireRole('CUSTOMER').
export async function listMine(req, res, next) {
  try {
    res.json({ refunds: await refundService.listMyRefunds(req.user.id) });
  } catch (err) {
    next(err);
  }
}

// GET /admin/refunds. Runs after requireAuth, requireRole('SALES_MANAGER') and the query check.
export async function adminList(req, res, next) {
  try {
    res.json({ refunds: await refundService.listRefunds(req.validatedQuery.status) });
  } catch (err) {
    next(err);
  }
}

// PATCH /admin/refunds/:id. Runs after requireAuth, requireRole('SALES_MANAGER'), the id and body checks.
export async function adminDecide(req, res, next) {
  try {
    res.json(await refundService.decideRefund(req.params.id, req.body.status, req.user.id));
  } catch (err) {
    next(err);
  }
}
