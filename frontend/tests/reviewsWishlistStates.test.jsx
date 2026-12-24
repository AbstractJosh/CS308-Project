import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ProductReviews from '../src/components/ProductReviews.jsx';
import WishlistButton from '../src/components/WishlistButton.jsx';
import WishlistPage from '../src/pages/WishlistPage.jsx';
import { StarInput, StarRating } from '../src/components/StarRating.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import { authApi, ordersApi, reviewsApi, wishlistApi } from '../src/api/endpoints.js';
import { tokenStore } from '../src/api/client.js';

// SCRUM-88: more frontend tests for reviews and the wishlist (Sezin's SCRUM-85, 86, 87).
// These cover the edge states the first tests did not: empty data, singular text, failed or slow
// API calls and the star components on their own. Every API call is mocked; no backend is needed.
const routerFlags = { v7_startTransition: true, v7_relativeSplatPath: true };
const customer = { id: 1, name: 'Demo Customer', email: 'customer@crema.com', role: 'CUSTOMER' };
const machine = { id: 3, name: 'Sage The Barista Express Impress' };
const grinder = { id: 40, name: 'Zassenhaus Manaos Hand Grinder' };
const card = (product) => ({
  ...product,
  model: 'Model',
  serialNumber: `CRM-XX-${product.id}`,
  description: 'A product.',
  quantityInStock: 5,
  price: 4199,
  warrantyStatus: 'No warranty',
  distributor: 'Crema official distributor',
  imageCount: 1,
  popularity: 10,
  categoryId: 1,
  inStock: true,
  category: { id: 1, name: 'Grinders', slug: 'grinders' },
});
const apiError = (status, message) => Object.assign(new Error(message), { status });
const noReviews = { reviews: [], averageRating: 0, ratingCount: 0, myReview: null };
const deliveredOrder = (productId) => ({ id: 7, status: 'DELIVERED', items: [{ id: 1, productId, quantity: 1 }] });

// A promise the test finishes by hand, to see the page while an API call is still running.
function later() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function logIn(user = customer) {
  tokenStore.set('saved-token');
  vi.spyOn(authApi, 'me').mockResolvedValue({ user });
}

function renderInApp(element) {
  return render(
    <MemoryRouter future={routerFlags}>
      <ToastProvider>
        <AuthProvider>{element}</AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

afterEach(() => vi.restoreAllMocks());

describe('StarRating and StarInput', () => {
  it('keeps the shown rating between 0 and 5', () => {
    const { container, rerender } = render(<StarRating value={7} />);
    expect(screen.getByRole('img', { name: 'Rated 5.0 out of 5' })).toBeInTheDocument();

    rerender(<StarRating value={null} />);
    expect(screen.getByRole('img', { name: 'Rated 0.0 out of 5' })).toBeInTheDocument();
    const fills = [...container.querySelectorAll('.star-rating-fill')].map((el) => el.style.width);
    expect(fills).toEqual(['0%', '0%', '0%', '0%', '0%']);
  });

  it('reports the picked star and lights up the stars up to it', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<StarInput value={3} onChange={onChange} />);
    expect(screen.getByRole('radio', { name: '3 stars' })).toBeChecked();
    expect(container.querySelectorAll('.star-input-on')).toHaveLength(3);

    await user.click(screen.getByRole('radio', { name: '1 star' }));
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it('links the error message to the stars for screen readers', () => {
    render(<StarInput value={0} onChange={() => {}} error="Choose a rating from 1 to 5 stars" />);
    const group = screen.getByRole('group', { name: 'Your rating' });
    expect(group).toHaveAttribute('aria-describedby', 'rating-error');
    expect(document.getElementById('rating-error')).toHaveTextContent('Choose a rating from 1 to 5 stars');
  });
});

describe('ProductReviews edge states', () => {
  const summary = () => screen.getByRole('complementary', { name: 'Rating summary' });

  it('shows a product with no ratings and no comments yet', async () => {
    vi.spyOn(reviewsApi, 'list').mockResolvedValue(noReviews);
    renderInApp(<ProductReviews product={machine} />);
    expect(await screen.findByText('No ratings yet')).toBeInTheDocument();
    expect(within(summary()).getByText('–')).toBeInTheDocument();
    expect(screen.getByText('No comments yet.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Comments' })).not.toBeInTheDocument();
  });

  it('says "1 rating", not "1 ratings"', async () => {
    vi.spyOn(reviewsApi, 'list').mockResolvedValue({ ...noReviews, averageRating: 4, ratingCount: 1 });
    renderInApp(<ProductReviews product={machine} />);
    expect(await screen.findByText('Based on 1 rating')).toBeInTheDocument();
  });

  it('does not let a customer review when only another product was delivered', async () => {
    logIn();
    vi.spyOn(reviewsApi, 'list').mockResolvedValue(noReviews);
    vi.spyOn(ordersApi, 'list').mockResolvedValue({ orders: [deliveredOrder(grinder.id)] });
    renderInApp(<ProductReviews product={machine} />);
    expect(await screen.findByText(/once an order with it has been delivered/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument();
  });

  it('hides the form when the orders cannot be checked', async () => {
    logIn();
    vi.spyOn(reviewsApi, 'list').mockResolvedValue(noReviews);
    vi.spyOn(ordersApi, 'list').mockRejectedValue(apiError(0, 'Cannot reach the server. Is the backend running?'));
    renderInApp(<ProductReviews product={machine} />);
    expect(await screen.findByText(/once an order with it has been delivered/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument();
  });

  it('counts the comment characters and blocks a second click while sending', async () => {
    logIn();
    const mine = { id: 9, rating: 5, comment: 'Great', status: 'PENDING' };
    vi.spyOn(reviewsApi, 'list')
      .mockResolvedValueOnce(noReviews)
      .mockResolvedValueOnce({ ...noReviews, averageRating: 5, ratingCount: 1, myReview: mine });
    vi.spyOn(ordersApi, 'list').mockResolvedValue({ orders: [deliveredOrder(machine.id)] });
    const answer = later();
    const create = vi.spyOn(reviewsApi, 'create').mockReturnValue(answer.promise);
    const user = userEvent.setup();
    renderInApp(<ProductReviews product={machine} />);

    await user.click(await screen.findByRole('radio', { name: '5 stars' }));
    await user.type(screen.getByLabelText('Comment (optional)'), 'Great');
    expect(screen.getByText(/^5\/1000\./)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Send review' }));
    const sending = screen.getByRole('button', { name: 'Sending…' });
    expect(sending).toBeDisabled();
    await user.click(sending);
    expect(create).toHaveBeenCalledTimes(1);

    answer.resolve({ review: mine });
    expect(await screen.findByText('Your review')).toBeInTheDocument();
  });
});

describe('Wishlist edge states', () => {
  it('keeps the heart disabled until the saved products are known', async () => {
    logIn();
    const saved = later();
    vi.spyOn(wishlistApi, 'list').mockReturnValue(saved.promise);
    renderInApp(<WishlistButton product={machine} />);
    expect(await screen.findByRole('button', { name: 'Save to wishlist' })).toBeDisabled();

    saved.resolve({ products: [] });
    expect(await screen.findByRole('button', { name: 'Save to wishlist' })).toBeEnabled();
  });

  it('still lets a customer save when the wishlist could not be loaded', async () => {
    logIn();
    vi.spyOn(wishlistApi, 'list').mockRejectedValue(apiError(500, 'Request failed (500)'));
    renderInApp(<WishlistButton product={machine} />);
    // The heart shows disabled while the wishlist loads; wait until the failed load is handled.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save to wishlist', pressed: false })).toBeEnabled());
    expect(screen.queryByRole('link', { name: 'View wishlist' })).not.toBeInTheDocument();
  });

  it('does not call the wishlist API for a guest', async () => {
    const list = vi.spyOn(wishlistApi, 'list');
    const add = vi.spyOn(wishlistApi, 'add');
    const user = userEvent.setup();
    renderInApp(<WishlistButton product={machine} />);
    await user.click(await screen.findByRole('button', { name: 'Save to wishlist' }));
    expect(list).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it('shows "Removing…" on the wishlist page while the product is removed', async () => {
    logIn();
    vi.spyOn(wishlistApi, 'list').mockResolvedValue({ products: [card(machine), card(grinder)] });
    const answer = later();
    vi.spyOn(wishlistApi, 'remove').mockReturnValue(answer.promise);
    const user = userEvent.setup();
    renderInApp(<WishlistPage />);

    await user.click(await screen.findByRole('button', { name: `Remove ${machine.name} from wishlist` }));
    const removing = screen.getByRole('button', { name: `Remove ${machine.name} from wishlist` });
    expect(removing).toBeDisabled();
    expect(removing).toHaveTextContent('Removing…');
    expect(screen.getByRole('button', { name: `Remove ${grinder.name} from wishlist` })).toBeEnabled();

    answer.resolve({ products: [card(grinder)] });
    expect(await screen.findByText('1 product')).toBeInTheDocument();
  });

  it('keeps the product and shows the reason when removing fails', async () => {
    logIn();
    vi.spyOn(wishlistApi, 'list').mockResolvedValue({ products: [card(machine)] });
    vi.spyOn(wishlistApi, 'remove').mockRejectedValue(apiError(404, 'Product not found'));
    const user = userEvent.setup();
    renderInApp(<WishlistPage />);

    await user.click(await screen.findByRole('button', { name: `Remove ${machine.name} from wishlist` }));
    expect(await screen.findByRole('status')).toHaveTextContent('Product not found');
    expect(screen.getByRole('link', { name: machine.name })).toBeInTheDocument();
    expect(screen.getByText('1 product')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Remove ${machine.name} from wishlist` })).toBeEnabled();
  });
});
