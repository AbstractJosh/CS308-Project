import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HomeHero from '../src/components/HomeHero.jsx';

// jsdom has no video player: play and pause are counted, the times are set by hand.
let play;
let pause;
let showOnScreen;

function renderHero() {
  const { container } = render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <HomeHero />
    </MemoryRouter>
  );
  return [...container.querySelectorAll('video')];
}

function setTimes(video, { currentTime, duration = 8, readyState = 4 }) {
  Object.defineProperty(video, 'duration', { value: duration, configurable: true });
  Object.defineProperty(video, 'readyState', { value: readyState, configurable: true });
  Object.defineProperty(video, 'currentTime', { value: currentTime, configurable: true, writable: true });
}

describe('HomeHero', () => {
  beforeEach(() => {
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback) {
          showOnScreen = (isIntersecting) => act(() => callback([{ isIntersecting }]));
        }
        observe() {}
        disconnect() {}
      }
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('plays only while it is on screen', () => {
    const [beans] = renderHero();
    expect(play).not.toHaveBeenCalled();
    showOnScreen(true);
    expect(play.mock.contexts).toEqual([beans]);
    pause.mockClear();
    showOnScreen(false);
    expect(pause.mock.contexts).toContain(beans);
  });

  it('fades to the next clip just before the end, once that one is loaded', () => {
    const [beans, grinder] = renderHero();
    showOnScreen(true);
    setTimes(beans, { currentTime: 7.5 });
    setTimes(grinder, { currentTime: 0, readyState: 0 });
    fireEvent.timeUpdate(beans);
    expect(beans).toHaveClass('is-current');

    setTimes(grinder, { currentTime: 0 });
    fireEvent.timeUpdate(beans);
    expect(grinder).toHaveClass('is-current');
    expect(beans).toHaveClass('is-previous');
    expect(play.mock.contexts.at(-1)).toBe(grinder);
  });

  it('plays the clip again when the next one is still loading at the end', () => {
    const [beans] = renderHero();
    showOnScreen(true);
    setTimes(beans, { currentTime: 8 });
    fireEvent.ended(beans);
    expect(beans).toHaveClass('is-current');
    expect(beans.currentTime).toBe(0);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('stops and starts with the pause button', () => {
    const [beans] = renderHero();
    showOnScreen(true);
    pause.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Pause the video' }));
    expect(pause.mock.contexts).toContain(beans);
    fireEvent.click(screen.getByRole('button', { name: 'Play the video' }));
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('stays a still picture for visitors who want less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    renderHero();
    showOnScreen(true);
    expect(play).not.toHaveBeenCalled();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the top bar over the hero', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is marked dark while the hero is under it, and light again after', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    rect.mockReturnValue({ top: 0, bottom: 900 });
    const { unmount } = render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <HomeHero />
      </MemoryRouter>
    );
    expect(document.documentElement).toHaveAttribute('data-bar', 'dark');

    rect.mockReturnValue({ top: -900, bottom: 0 });
    fireEvent.scroll(window);
    expect(document.documentElement).not.toHaveAttribute('data-bar');

    rect.mockReturnValue({ top: 0, bottom: 900 });
    fireEvent.scroll(window);
    expect(document.documentElement).toHaveAttribute('data-bar', 'dark');
    unmount(); // going to another page
    expect(document.documentElement).not.toHaveAttribute('data-bar');
  });
});
