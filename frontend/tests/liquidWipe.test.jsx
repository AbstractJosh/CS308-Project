import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import LiquidWipe from '../src/components/LiquidWipe.jsx';
import SmoothScroll from '../src/components/SmoothScroll.jsx';
import { dropOutline, wipeKeyframes } from '../src/utils/liquid.js';

function Where() {
  return <p data-testid="path">{useLocation().pathname + useLocation().search}</p>;
}

function renderAt(path) {
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <LiquidWipe />
      <Link to="/">Home</Link>
      <Link to="/shop?q=moka">Shop</Link>
      <Link to="/cart">Cart</Link>
      <Where />
    </MemoryRouter>
  );
}

describe('LiquidWipe', () => {
  afterEach(() => {
    delete document.startViewTransition;
  });

  function fakeTransitions() {
    const updates = [];
    document.startViewTransition = vi.fn((update) => {
      updates.push(update());
      return { ready: Promise.reject(new Error('skipped')) };
    });
    return updates;
  }

  it('wipes from home to the shop and waits for the new page', async () => {
    const updates = fakeTransitions();
    renderAt('/');
    fireEvent.click(screen.getByText('Shop'));
    await updates[0];
    expect(screen.getByTestId('path')).toHaveTextContent('/shop?q=moka');
    fireEvent.click(screen.getByText('Home'));
    await updates[1];
    expect(screen.getByTestId('path').textContent).toBe('/');
  });

  it('leaves other links alone', () => {
    fakeTransitions();
    renderAt('/');
    fireEvent.click(screen.getByText('Cart'));
    expect(document.startViewTransition).not.toHaveBeenCalled();
    expect(screen.getByTestId('path')).toHaveTextContent('/cart');
  });

  it('still navigates in a browser without view transitions', () => {
    renderAt('/');
    fireEvent.click(screen.getByText('Shop'));
    expect(screen.getByTestId('path')).toHaveTextContent('/shop');
  });

  it('ends with the whole window covered', () => {
    const { page, hole } = wipeKeyframes(1200, 40, 1440, 900);
    expect(page).toHaveLength(hole.length);
    const last = page.at(-1).match(/-?[\d.]+px -?[\d.]+px/g).map((pair) => pair.split(' ').map(parseFloat));
    const nearest = Math.min(...last.map(([px, py]) => Math.hypot(px - 1200, py - 40)));
    expect(nearest).toBeGreaterThan(Math.hypot(1200, 860));
    expect(dropOutline(5, 5, 0, 0, 1).every(([px, py]) => px === 5 && py === 5)).toBe(true);
  });
});

describe('SmoothScroll', () => {
  function wheel(target, wheelDeltaY, init = {}) {
    const event = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true, ...init });
    Object.defineProperty(event, 'wheelDeltaY', { value: wheelDeltaY });
    target.dispatchEvent(event);
    return event.defaultPrevented; // true: the page glides instead of the browser scrolling
  }

  it('takes over wheel notches only', () => {
    render(
      <>
        <SmoothScroll />
        <div data-testid="list" style={{ overflowY: 'auto' }} />
      </>
    );
    const list = screen.getByTestId('list');
    expect(wheel(document.body, -120)).toBe(true);
    expect(wheel(document.body, -37)).toBe(false); // touchpad
    expect(wheel(document.body, -120, { ctrlKey: true })).toBe(false); // zoom
    Object.defineProperty(list, 'scrollHeight', { value: 500 });
    expect(wheel(list, -120)).toBe(false); // scrolls by itself
  });
});
