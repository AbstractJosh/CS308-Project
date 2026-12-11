import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { signToken } from '../../src/utils/jwt.js';
import * as reviewService from '../../src/services/review.service.js';
import { conflict, forbidden, notFound } from '../../src/utils/httpError.js';

// Sprint 3 (Luis): the service is mocked, so these tests check only the routes: paths,
// the login and role checks, validation, status codes and the answer shapes.
vi.mock('../../src/services/review.service.js', () => ({
  listProductReviews: vi.fn(),
  createReview: vi.fn(),
  listComments: vi.fn(),
  decideComment: vi.fn(),
}));

const tokenFor = (id, role) => ({ Authorization: `Bearer ${signToken({ id, role })}` });
const customer = tokenFor(7, 'CUSTOMER');
const manager = tokenFor(2, 'PRODUCT_MANAGER');

const review = {
  id: 100,
  productId: 3,
  productName: 'Sage The Barista Express Impress',
  customerName: 'Demo Customer',
  rating: 5,
  comment: 'Lovely crema.',
  status: 'PENDING',
  createdAt: '2026-11-29T10:00:00.000Z',
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/products/:id/reviews', () => {
  const answer = { reviews: [], averageRating: 4.5, ratingCount: 2, myReview: null };

  it('works for guests and answers the summary as it is', async () => {
    reviewService.listProductReviews.mockResolvedValue(answer);
    const res = await request(app).get('/api/products/3/reviews');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(answer);
    expect(reviewService.listProductReviews).toHaveBeenCalledWith(3, undefined);
  });

  it('passes the logged-in user, so the answer can hold their own review', async () => {
    reviewService.listProductReviews.mockResolvedValue({ ...answer, myReview: review });
    const res = await request(app).get('/api/products/3/reviews').set(customer);
    expect(res.status).toBe(200);
    expect(reviewService.listProductReviews).toHaveBeenCalledWith(3, 7);
  });

  it('treats a bad token as a guest instead of answering 401', async () => {
    reviewService.listProductReviews.mockResolvedValue(answer);
    const res = await request(app).get('/api/products/3/reviews').set({ Authorization: 'Bearer forged' });
    expect(res.status).toBe(200);
    expect(reviewService.listProductReviews).toHaveBeenCalledWith(3, undefined);
  });

  it('answers 400 for a bad id and passes the 404 of a missing product through', async () => {
    expect((await request(app).get('/api/products/abc/reviews')).status).toBe(400);
    reviewService.listProductReviews.mockRejectedValue(notFound('Product not found'));
    const res = await request(app).get('/api/products/999/reviews');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Product not found' });
  });
});

describe('POST /api/products/:id/reviews', () => {
  it('answers 201 { review } and gives the service the parsed body', async () => {
    reviewService.createReview.mockResolvedValue(review);
    const res = await request(app)
      .post('/api/products/3/reviews')
      .set(customer)
      .send({ rating: 5, comment: '  Lovely crema.  ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ review });
    expect(reviewService.createReview).toHaveBeenCalledWith(7, 3, { rating: 5, comment: 'Lovely crema.' });
  });

  it('answers 401 without a token and 403 for staff', async () => {
    expect((await request(app).post('/api/products/3/reviews').send({ rating: 5 })).status).toBe(401);
    const res = await request(app).post('/api/products/3/reviews').set(manager).send({ rating: 5 });
    expect(res.status).toBe(403);
    expect(reviewService.createReview).not.toHaveBeenCalled();
  });

  it.each([[{}], [{ rating: 0 }], [{ rating: 6 }], [{ rating: 3.5 }], [{ rating: '5' }]])(
    'answers 400 for %j',
    async (body) => {
      const res = await request(app).post('/api/products/3/reviews').set(customer).send(body);
      expect(res.status).toBe(400);
      expect(res.body.details[0].field).toBe('rating');
      expect(reviewService.createReview).not.toHaveBeenCalled();
    },
  );

  it('answers 403 when the product is not in a delivered order of the customer', async () => {
    reviewService.createReview.mockRejectedValue(forbidden('You can only review products from a delivered order'));
    const res = await request(app).post('/api/products/3/reviews').set(customer).send({ rating: 4 });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'You can only review products from a delivered order' });
  });

  it('answers 409 for a second review of the same product', async () => {
    reviewService.createReview.mockRejectedValue(conflict('You have already reviewed this product'));
    const res = await request(app).post('/api/products/3/reviews').set(customer).send({ rating: 4 });
    expect(res.status).toBe(409);
  });
});

describe('comment approval routes are for product managers only', () => {
  const routes = [
    ['get', '/api/admin/comments'],
    ['patch', '/api/admin/comments/100'],
  ];

  it.each(routes)('%s %s answers 401 without a token', async (method, path) => {
    expect((await request(app)[method](path).send({ status: 'APPROVED' })).status).toBe(401);
  });

  it.each(routes)('%s %s answers 403 for a customer', async (method, path) => {
    const res = await request(app)[method](path).set(customer).send({ status: 'APPROVED' });
    expect(res.status).toBe(403);
    expect(reviewService.listComments).not.toHaveBeenCalled();
    expect(reviewService.decideComment).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/comments', () => {
  it('answers 200 { comments }, filtered by status when one is given', async () => {
    reviewService.listComments.mockResolvedValue([review]);
    const res = await request(app).get('/api/admin/comments?status=PENDING').set(manager);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ comments: [review] });
    expect(reviewService.listComments).toHaveBeenCalledWith('PENDING');
  });

  it('lists every comment without a status and answers 400 for an unknown one', async () => {
    reviewService.listComments.mockResolvedValue([]);
    await request(app).get('/api/admin/comments').set(manager);
    expect(reviewService.listComments).toHaveBeenCalledWith(undefined);
    expect((await request(app).get('/api/admin/comments?status=SPAM').set(manager)).status).toBe(400);
  });
});

describe('PATCH /api/admin/comments/:id', () => {
  it('approves or rejects and answers 200 { comment }', async () => {
    reviewService.decideComment.mockResolvedValue({ ...review, status: 'APPROVED' });
    const res = await request(app).patch('/api/admin/comments/100').set(manager).send({ status: 'APPROVED' });
    expect(res.status).toBe(200);
    expect(res.body.comment.status).toBe('APPROVED');
    expect(reviewService.decideComment).toHaveBeenCalledWith(100, 'APPROVED');
  });

  it('answers 400 for PENDING or no status, and passes the 404 through', async () => {
    const bad = await request(app).patch('/api/admin/comments/100').set(manager).send({ status: 'PENDING' });
    expect(bad.status).toBe(400);
    reviewService.decideComment.mockRejectedValue(notFound('Comment not found'));
    const res = await request(app).patch('/api/admin/comments/999').set(manager).send({ status: 'REJECTED' });
    expect(res.status).toBe(404);
  });
});
