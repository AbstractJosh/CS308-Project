import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import GlassPane from '../src/components/GlassPane.jsx';

describe('GlassPane', () => {
  const realObserver = globalThis.ResizeObserver;
  afterEach(() => {
    globalThis.ResizeObserver = realObserver;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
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

  // jsdom has no layout, so every element says it has this size.
  function measureAs(width, height) {
    globalThis.ResizeObserver = class {
      constructor(callback) {
        this.callback = callback;
      }
      observe(target) {
        this.callback([{ target }]);
      }
      disconnect() {}
    };
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
  }

  it('bends what is behind it, at its own size, in a Chromium browser', () => {
    measureAs(300, 58);
    vi.stubGlobal('ImageData', class {});
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/140.0 OPR/125.0');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ putImageData() {} });
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,map');
    const { container } = render(
      <GlassPane radius={999}>
        <span>Bar</span>
      </GlassPane>
    );
    const image = container.querySelector('filter feImage');
    expect(image).toHaveAttribute('href', 'data:image/png;base64,map');
    expect(image).toHaveAttribute('width', '300');
    expect(container.querySelector('.glass-pane-layer')).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the plain frosted glass in other browsers', () => {
    measureAs(300, 58);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Version/18.0 Safari/605.1.15');
    const { container } = render(
      <GlassPane radius={999}>
        <span>Bar</span>
      </GlassPane>
    );
    expect(container.querySelector('filter')).toBeNull();
    expect(container.querySelector('.glass-pane-layer')).not.toBeNull();
  });

  it('leans to the pointer only when it wobbles and motion is allowed', () => {
    function pointAt(props) {
      const { container, unmount } = render(<GlassPane radius={18} {...props} />);
      const pane = container.querySelector('.glass-pane');
      vi.spyOn(pane, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100 });
      fireEvent.pointerMove(pane, { clientX: 100, clientY: 50 });
      const style = { lean: pane.style.getPropertyValue('--lean-x'), light: pane.style.getPropertyValue('--glass-light') };
      unmount();
      return style;
    }
    expect(pointAt({ wobble: true }).lean).not.toBe('');
    expect(pointAt({}).lean).toBe('');
    expect(pointAt({}).light).not.toBe('');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(pointAt({ wobble: true })).toEqual({ lean: '', light: '' });
  });
});
