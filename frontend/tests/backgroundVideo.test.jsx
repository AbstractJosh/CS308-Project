import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BackgroundVideo from '../src/components/BackgroundVideo.jsx';

// The band and footer videos: they play only while on screen, can be paused, and stay on
// their poster when the visitor asked for less motion (WCAG 2.2.2).
let observers;

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback) {
        this.callback = callback;
        observers.push(this);
      }
      observe() {}
      disconnect() {}
    }
  );
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function scrollIntoView(visible) {
  act(() => observers.forEach((observer) => observer.callback([{ isIntersecting: visible }])));
}

describe('BackgroundVideo', () => {
  it('does not autoplay: it starts only once it is on screen', () => {
    const { container } = render(<BackgroundVideo name="milk-pour" />);
    const video = container.querySelector('video');
    expect(video).not.toHaveAttribute('autoplay');
    expect(video).toHaveAttribute('poster', '/videos/milk-pour.jpg');
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    scrollIntoView(true);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    scrollIntoView(false);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it('pauses and plays again on request', async () => {
    const user = userEvent.setup();
    render(<BackgroundVideo name="milk-pour" />);
    scrollIntoView(true);
    await user.click(screen.getByRole('button', { name: 'Pause the video' }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Play the video' }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
  });

  it('stays on its poster when motion is reduced', () => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    render(<BackgroundVideo name="milk-pour" />);
    scrollIntoView(true);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Pause the video' })).not.toBeInTheDocument();
  });
});
