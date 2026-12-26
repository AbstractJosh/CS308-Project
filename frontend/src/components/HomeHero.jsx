import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play } from 'lucide-react';
import GlassBar from './GlassBar.jsx';
import { useDarkUnderBar } from '../hooks/useDarkUnderBar.js';
import { sectionPath } from '../utils/sections.js';
import './HomeHero.css';

// The full-screen opening of the home page (SCRUM-136): four clips take turns behind a glass
// panel. Each clip fades into the next one shortly before it ends.
const CLIPS = ['beans', 'grinder', 'brewer', 'latte'];
const FADE_SECONDS = 1.2; // the same time as the fade in HomeHero.css

function wantsLessMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export default function HomeHero() {
  const heroRef = useRef(null);
  const clipRefs = useRef([]);
  // previous stays visible under the new clip, so the fade never shows the dark background
  const [clip, setClip] = useState({ current: 0, previous: null });
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [still] = useState(wantsLessMotion); // reduced motion: one still picture, no video

  const { current, previous } = clip;
  const next = (current + 1) % CLIPS.length;
  const playing = onScreen && !paused && !still;

  useDarkUnderBar(heroRef);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(heroRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (playing) {
      clipRefs.current[current].play().catch(() => {});
    } else {
      clipRefs.current.filter((video) => !video.paused).forEach((video) => video.pause());
    }
  }, [playing, current]);

  function handleTimeUpdate(index) {
    const video = clipRefs.current[index];
    const upcoming = clipRefs.current[next];
    if (index !== current || !(video.duration - video.currentTime < FADE_SECONDS)) return;
    if (upcoming.readyState < 3) return; // not loaded yet: handleEnded decides
    upcoming.currentTime = 0;
    setClip({ current: next, previous: current });
  }

  // Only reached when the next clip was too slow to load: play this one again meanwhile.
  function handleEnded(index) {
    if (index !== current) return;
    clipRefs.current[index].currentTime = 0;
    clipRefs.current[index].play().catch(() => {});
  }

  return (
    <section className="home-hero" aria-label="Welcome" ref={heroRef}>
      <div className="home-hero-clips" aria-hidden="true">
        {CLIPS.map((name, index) => (
          <video
            key={name}
            ref={(element) => {
              if (element) clipRefs.current[index] = element;
            }}
            className={`home-hero-clip ${index === current ? 'is-current' : ''} ${index === previous ? 'is-previous' : ''}`}
            src={`/videos/home/hero-${name}.mp4`}
            poster={index === 0 ? `/videos/home/${still ? 'hero-still' : 'hero-beans'}.jpg` : undefined}
            preload={!still && (index === current || (index === next && onScreen)) ? 'auto' : 'none'}
            muted
            playsInline
            onTimeUpdate={() => handleTimeUpdate(index)}
            onEnded={() => handleEnded(index)}
          />
        ))}
      </div>

      <GlassBar className="glass-rim home-hero-box" radius={32} strength={110} bezel={32}>
        <h1>Make the coffee you&apos;d queue for.</h1>
        <p>Espresso machines, grinders, manual brewers and fresh beans. Everything between the bean and the cup.</p>
        <div className="home-hero-actions">
          <Link to={sectionPath('machines')} className="btn btn-primary">
            Shop machines
          </Link>
          <Link to={sectionPath('coffee')} className="btn btn-secondary">
            Shop coffee
          </Link>
        </div>
      </GlassBar>

      {!still && (
        <GlassBar
          as="button"
          type="button"
          className="glass-rim home-hero-pause"
          strength={36}
          bezel={16}
          aria-label={paused ? 'Play the video' : 'Pause the video'}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" strokeWidth={0} />}
        </GlassBar>
      )}
    </section>
  );
}
