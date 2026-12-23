import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ProductReviews from '../src/components/ProductReviews.jsx';
import { StarRating } from '../src/components/StarRating.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import { authApi, ordersApi, reviewsApi } from '../src/api/endpoints.js';
import { tokenStore } from '../src/api/client.js';

// SCRUM-85, SCRUM-87: ratings and comments on the product page (req 5, handbook 7.7), on Luis's
// reviews API. The reviews (GET/POST /products/:id/reviews), who is logged in (GET /auth/me) and
// their orders (GET /orders) are mocked; no backend is needed.
// Product 3 has four ratings (5, 4, 4, 5) and two approved comments; the API lists only those.
const machine = { id: 3, name: 'Sage The Barista Express Impress' };
const customer = { id: 1, name: 'Demo Customer', email: 'customer@crema.com', role: 'CUSTOMER' };
const deliveredOrder = { id: 7, status: 'DELIVERED', items: [{ id: 1, productId: 3, quantity: 1 }] };
const apiError = (status, message) => Object.assign(new Error(message), { status });
const review = (fields) => ({
  productId: 3,
  productName: machine.name,
  createdAt: '2026-11-20T10:00:00.000Z',
  ...fields,
});
const approved = [
  review({ id: 2, customerName: 'Selin Öztürk', rating: 4, comment: 'Fast warm-up and easy to clean.', status: 'APPROVED' }),
  review({ id: 1, customerName: 'Mert Aydın', rating: 5, comment: 'The assisted tamping really helps.', status: 'APPROVED' }),
];
const productReviews = (fields) => ({ reviews: approved, averageRating: 4.5, ratingCount: 4, myReview: null, ...fields });

function renderReviews({ user = null, orders = [], reviews = productReviews() } = {}) {
  if (!vi.isMockFunction(reviewsApi.list)) vi.spyOn(reviewsApi, 'list').mockResolvedValue(reviews);
  if (user) {
    tokenStore.set('saved-token');
    vi.spyOn(authApi, 'me').mockResolvedValue({ user });
    vi.spyOn(ordersApi, 'list').mockResolvedValue({ orders });
  }
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <ProductReviews product={machine} />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

const summary = () => screen.getByRole('complementary', { name: 'Rating summary' });

afterEach(() => vi.restoreAllMocks());

describe('ProductReviews', () => {
  it('shows the average of every rating and only the approved comments', async () => {
    renderReviews();
    expect(await screen.findByText('4.5')).toBeInTheDocument(); // (5 + 4 + 4 + 5) / 4
    expect(reviewsApi.list).toHaveBeenCalledWith(3);
    expect(within(summary()).getByText('Based on 4 ratings')).toBeInTheDocument();
    const comments = screen.getByRole('list', { name: 'Comments' });
    expect(within(comments).getAllByRole('listitem')).toHaveLength(2);
    expect(within(comments).getByText(/assisted tamping really helps/)).toBeInTheDocument();
    expect(within(comments).getByText('Mert Aydın')).toBeInTheDocument();
  });

  it('asks a guest to log in, and comes back to this product after', async () => {
    renderReviews();
    const link = await screen.findByRole('link', { name: 'Log in' });
    expect(link).toHaveAttribute('href', '/login?redirect=%2Fproducts%2F3&reason=review');
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument();
  });

  it('does not let a customer review a product that was not delivered to them', async () => {
    const notYet = { id: 8, status: 'IN_TRANSIT', items: [{ id: 2, productId: 3, quantity: 1 }] };
    renderReviews({ user: customer, orders: [notYet] });
    expect(await screen.findByText(/once an order with it has been delivered/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument();
  });

  it('does not show the form to staff', async () => {
    renderReviews({ user: { ...customer, role: 'PRODUCT_MANAGER' } });
    expect(await screen.findByText('Only customers can rate products.')).toBeInTheDocument();
  });

  it('needs a rating, and keeps comments to 1000 characters', async () => {
    const user = userEvent.setup();
    renderReviews({ user: customer, orders: [deliveredOrder] });
    await user.click(await screen.findByRole('button', { name: 'Send review' }));
    expect(screen.getByText('Choose a rating from 1 to 5 stars')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '4 stars' }));
    await user.click(screen.getByLabelText('Comment (optional)'));
    await user.paste('x'.repeat(1001));
    await user.click(screen.getByRole('button', { name: 'Send review' }));
    expect(screen.getByText('Comments can be at most 1000 characters')).toBeInTheDocument();
    expect(screen.queryByText('Your review')).not.toBeInTheDocument();
  });

  it('counts a delivered customer\'s rating at once and holds the comment for approval', async () => {
    const mine = review({ id: 9, customerName: customer.name, rating: 3, comment: 'Good, but loud in the morning.', status: 'PENDING' });
    vi.spyOn(reviewsApi, 'list')
      .mockResolvedValueOnce(productReviews())
      .mockResolvedValueOnce(productReviews({ averageRating: 4.2, ratingCount: 5, myReview: mine }));
    const create = vi.spyOn(reviewsApi, 'create').mockResolvedValue({ review: mine });
    const user = userEvent.setup();
    renderReviews({ user: customer, orders: [deliveredOrder] });
    await user.click(await screen.findByRole('radio', { name: '3 stars' }));
    await user.type(screen.getByLabelText('Comment (optional)'), 'Good, but loud in the morning.');
    await user.click(screen.getByRole('button', { name: 'Send review' }));

    expect(create).toHaveBeenCalledWith(3, { rating: 3, comment: 'Good, but loud in the morning.' });
    expect(await screen.findByText('Your review')).toBeInTheDocument();
    expect(within(summary()).getByText('4.2')).toBeInTheDocument(); // (18 + 3) / 5
    expect(within(summary()).getByText('Based on 5 ratings')).toBeInTheDocument();
    expect(screen.getByText(/waiting for a product manager to approve it/)).toBeInTheDocument();
    expect(screen.queryByText('Good, but loud in the morning.')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('your comment will appear after approval');
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument(); // only once
  });

  it('accepts a rating without a comment', async () => {
    const mine = review({ id: 9, customerName: customer.name, rating: 5, comment: null, status: null });
    vi.spyOn(reviewsApi, 'list')
      .mockResolvedValueOnce(productReviews())
      .mockResolvedValueOnce(productReviews({ averageRating: 4.6, ratingCount: 5, myReview: mine }));
    vi.spyOn(reviewsApi, 'create').mockResolvedValue({ review: mine });
    const user = userEvent.setup();
    renderReviews({ user: customer, orders: [deliveredOrder] });
    await user.click(await screen.findByRole('radio', { name: '5 stars' }));
    await user.click(screen.getByRole('button', { name: 'Send review' }));
    expect(await screen.findByText('Your review')).toBeInTheDocument();
    expect(screen.queryByText(/waiting for a product manager/)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Thanks! Your rating is live.');
  });

  it('shows the customer\'s own review from the server instead of the form', async () => {
    const mine = review({ id: 9, customerName: customer.name, rating: 2, comment: 'Not for me.', status: 'REJECTED' });
    renderReviews({ user: customer, orders: [deliveredOrder], reviews: productReviews({ myReview: mine }) });
    expect(await screen.findByText('Your review')).toBeInTheDocument();
    expect(screen.getByText('Your comment was not approved, so it is not shown.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument();
  });

  it('shows the API\'s reason when the review is refused, and lets the customer try again', async () => {
    vi.spyOn(reviewsApi, 'create').mockRejectedValue(apiError(409, 'You have already reviewed this product'));
    const user = userEvent.setup();
    renderReviews({ user: customer, orders: [deliveredOrder] });
    await user.click(await screen.findByRole('radio', { name: '4 stars' }));
    await user.click(screen.getByRole('button', { name: 'Send review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You have already reviewed this product');
    expect(screen.getByRole('button', { name: 'Send review' })).toBeEnabled();
    expect(within(summary()).getByText('Based on 4 ratings')).toBeInTheDocument(); // nothing changed
  });

  it('says so when the reviews cannot be loaded', async () => {
    vi.spyOn(reviewsApi, 'list').mockRejectedValue(apiError(0, 'Cannot reach the server. Is the backend running?'));
    renderReviews();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the reviews: Cannot reach the server');
  });
});

describe('StarRating', () => {
  it('reads the rating out and fills half a star for 4.5', () => {
    const { container } = render(<StarRating value={4.5} />);
    expect(screen.getByRole('img', { name: 'Rated 4.5 out of 5' })).toBeInTheDocument();
    const fills = [...container.querySelectorAll('.star-rating-fill')].map((el) => el.style.width);
    expect(fills).toEqual(['100%', '100%', '100%', '100%', '50%']);
  });
});
