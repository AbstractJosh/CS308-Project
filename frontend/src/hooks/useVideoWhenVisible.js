import { useEffect, useRef } from 'react';

// For background videos: give the ref to a muted <video preload="none">. It only loads and plays
// while it is on screen, and not at all when the visitor asked for reduced motion (the poster stays).
export function useVideoWhenVisible() {
  const ref = useRef(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || typeof IntersectionObserver === 'undefined') return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => {});
      else video.pause();
    });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return ref;
}
