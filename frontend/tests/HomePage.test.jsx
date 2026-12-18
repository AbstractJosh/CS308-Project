import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import HomePage from '../src/pages/HomePage.jsx';
import { productsApi } from '../src/api/endpoints.js';

vi.mock('../src/api/endpoints.js', () => import('./fixtures/fakeCatalog.js'));

function renderHome() {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <HomePage />
    </MemoryRouter>
  );
}

function sectionOf(heading) {
  return within(heading.closest('section'));
}

describe('HomePage', () => {
  let play;

  beforeEach(() => {
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the hero with its two actions', () => {
    renderHome();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Make the coffee you'd queue for.");
    expect(screen.getByRole('link', { name: 'Shop machines' })).toHaveAttribute('href', '/shop/espresso-machines');
    expect(screen.getByRole('link', { name: 'Shop coffee' })).toHaveAttribute('href', '/shop/coffee');
  });

  it('plays the hero video and pauses it on request', async () => {
    const user = userEvent.setup();
    renderHome();
    expect(play).toHaveBeenCalled();
    const pause = screen.getByRole('button', { name: 'Pause the video' });
    expect(pause).toHaveAttribute('aria-pressed', 'false');
    await user.click(pause);
    expect(screen.getByRole('button', { name: 'Play the video' })).toHaveAttribute('aria-pressed', 'true');
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it('shows only the poster when motion is reduced', () => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    renderHome();
    expect(play).not.toHaveBeenCalled();
    expect(document.querySelector('.home-hero video')).toHaveAttribute('poster', '/videos/hero-beans-falling.jpg');
  });

  it('keeps the poster when the browser blocks autoplay', async () => {
    play.mockRejectedValue(new DOMException('blocked', 'NotAllowedError'));
    renderHome();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'What people are buying' })).toBeInTheDocument();
  });

  it('links the five sections to a category each', async () => {
    renderHome();
    const links = sectionOf(screen.getByRole('heading', { level: 2, name: 'Shop by section' })).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/shop/espresso-machines',
      '/shop/french-press-moka',
      '/shop/grinders',
      '/shop/coffee',
      '/shop/care-accessories',
    ]);
    expect(links[0]).toHaveTextContent('Coffee Machines');
  });

  it('links the two bands', () => {
    renderHome();
    expect(screen.getByRole('link', { name: 'About us' })).toHaveAttribute('href', '/about');
    expect(screen.getByRole('link', { name: 'Find your coffee' })).toHaveAttribute('href', '/shop/coffee');
  });

  it('shows the four most popular products', async () => {
    renderHome();
    const heading = await screen.findByRole('heading', { level: 2, name: 'What people are buying' });
    const names = sectionOf(heading)
      .getAllByRole('article')
      .map((card) => within(card).getByRole('heading').textContent);
    expect(names).toHaveLength(4);
    expect(names.slice(0, 3)).toEqual([
      'Hola Sol Turkish Coffee 250 g',
      'Sage The Barista Express Impress',
      'Hola Sol Espresso Italiano Beans 250 g',
    ]);
  });

  it('shows the error and tries again', async () => {
    const user = userEvent.setup();
    vi.spyOn(productsApi, 'list').mockRejectedValueOnce(new Error('Cannot reach the server.'));
    renderHome();
    expect(await screen.findByText('Cannot reach the server.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'What people are buying' })).toBeInTheDocument();
  });
});
