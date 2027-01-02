import { useRef } from 'react';
import { Link } from 'react-router-dom';
import GlassBar from './GlassBar.jsx';
import { useDarkUnderBar } from '../hooks/useDarkUnderBar.js';
import { useVideoWhenVisible } from '../hooks/useVideoWhenVisible.js';
import { sectionPath } from '../utils/sections.js';
import './HomeStory.css';

// The two picture sections in the middle of the home page (SCRUM-136).

export function MilkBand() {
  const bandRef = useRef(null);
  const videoRef = useVideoWhenVisible();
  useDarkUnderBar(bandRef);

  return (
    <section className="home-band" aria-labelledby="home-band-title" ref={bandRef}>
      <video
        ref={videoRef}
        className="home-band-video"
        src="/videos/home/milk-pour.mp4"
        poster="/videos/home/milk-pour.jpg"
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
      />
      <div className="container home-band-text">
        <h2 id="home-band-title">Café quality, at your counter.</h2>
        <p>
          Everything we sell is something we would use behind a bar: machines, grinders, brewers and beans, chosen to
          work together.
        </p>
        <Link to="/about" className="btn btn-secondary">
          About us
        </Link>
      </div>
    </section>
  );
}

export function CupsBand() {
  return (
    <section className="container" aria-labelledby="home-cups-title">
      <div className="home-cups">
        <img
          className="home-cups-photo"
          src="/images/home/cups.jpg"
          alt="Nine cups of coffee in a grid, from light milky coffee to black"
          loading="lazy"
        />
        <GlassBar className="glass-rim home-cups-box" radius={32} strength={60} bezel={32}>
          <h2 id="home-cups-title">How do you take it?</h2>
          <p>
            From a pale flat white to a black ristretto, it starts with the beans. Light roasts taste brighter and
            fruitier, dark roasts heavier and more chocolatey.
          </p>
          <Link to={sectionPath('coffee')} className="btn btn-primary">
            Find your coffee
          </Link>
        </GlassBar>
      </div>
    </section>
  );
}
