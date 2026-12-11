// Sprint 3 (Luis): reads the request, calls one review service function, sends the answer.
import * as reviewService from '../services/review.service.js';

// GET /products/:id/reviews. req.user is set by optionalAuth only when a valid token was sent.
export async function list(req, res, next) {
  try {
    res.json(await reviewService.listProductReviews(req.params.id, req.user?.id));
  } catch (err) {
    next(err);
  }
}

// POST /products/:id/reviews. Runs after requireAuth and requireRole('CUSTOMER').
export async function create(req, res, next) {
  try {
    const review = await reviewService.createReview(req.user.id, req.params.id, req.body);
    res.status(201).json({ review });
  } catch (err) {
    next(err);
  }
}

// GET /admin/comments. Runs after requireAuth and requireRole('PRODUCT_MANAGER').
export async function adminList(req, res, next) {
  try {
    res.json({ comments: await reviewService.listComments(req.validatedQuery.status) });
  } catch (err) {
    next(err);
  }
}

// PATCH /admin/comments/:id. Runs after requireAuth and requireRole('PRODUCT_MANAGER').
export async function adminDecide(req, res, next) {
  try {
    res.json({ comment: await reviewService.decideComment(req.params.id, req.body.status) });
  } catch (err) {
    next(err);
  }
}
