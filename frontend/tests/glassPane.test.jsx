import { describe, it, expect, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import GlassPane from '../src/components/GlassPane.jsx';

describe('GlassPane', () => {
  const realObserver = globalThis.ResizeObserver;
  afterEach(() => {
    globalThis.ResizeObserver = realObserver;
  });

  it('renders its children', () => {
    render(
      <GlassPane radius={18}>
        <button type="button">Shop coffee</button>
      </GlassPane>
    );
    expect(screen.getByRole('button', { name: 'Shop coffee' })).toBeInTheDocument();
  });

  it('renders without ResizeObserver', () => {
    delete globalThis.ResizeObserver;
    render(
      <GlassPane radius={999} className="site-bar">
        <a href="/">Crema &amp; Co.</a>
      </GlassPane>
    );
    expect(screen.getByRole('link', { name: 'Crema & Co.' }).closest('.glass-pane')).toHaveClass('site-bar');
  });

  it('draws the glass once it knows its size', () => {
    globalThis.ResizeObserver = class {
      constructor(callback) {
        this.callback = callback;
      }
      observe(element) {
        this.callback([{ target: element, contentRect: { width: 300, height: 58 } }]);
      }
      disconnect() {}
    };
    const { container } = render(
      <GlassPane radius={999}>
        <span>Bar</span>
      </GlassPane>
    );
    const layer = container.querySelector('.glass-pane-layer');
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(layer.querySelector('[style*="width: 300px"]')).not.toBeNull();
  });
});
