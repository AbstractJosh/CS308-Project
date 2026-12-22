import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { playQuietly, prefersReducedMotion } from '../utils/motion.js';
import GlassPane from './GlassPane.jsx';
import './BackgroundVideo.css';

// A muted, looping video behind a band (home page, footer). It plays only while on screen,
// has a pause button (WCAG 2.2.2), and stays on its poster when motion is reduced.
// Its parent must be position: relative.
// label names the video in its pause button, so two of them on a page can be told apart.
export default function BackgroundVideo({ name, label = 'video', className = '' }) {
  const [reduced] = useState(prefersReducedMotion);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(typeof IntersectionObserver === 'undefined');
  const video = useRef(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !video.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.15 });
    observer.observe(video.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!video.current) return;
    if (!reduced && !paused && onScreen) playQuietly(video.current);
    else video.current.pause();
  }, [reduced, paused, onScreen]);

  return (
    <>
      <video
        ref={video}
        className={`background-video ${className}`.trim()}
        src={`/videos/${name}.mp4`}
        poster={`/videos/${name}.jpg`}
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden="true"
      />
      {!reduced && (
        <GlassPane radius={12} className="background-video-pause">
          <button
            type="button"
            className="background-video-pause-button"
            aria-label={`${paused ? 'Play' : 'Pause'} the ${label}`}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? <Play size={18} strokeWidth={1.6} /> : <Pause size={18} strokeWidth={1.6} />}
          </button>
        </GlassPane>
      )}
    </>
  );
}
