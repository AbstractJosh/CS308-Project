// True when the visitor asked their system for less motion: videos then stay on their poster.
export function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

// play() rejects when the browser blocks autoplay (Safari Low Power Mode); the poster then stays.
export function playQuietly(video) {
  video.play()?.catch(() => {});
}
