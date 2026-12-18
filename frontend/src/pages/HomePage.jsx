import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play } from 'lucide-react';
import GlassPane from '../components/GlassPane.jsx';
import ProductCard from '../components/ProductCard.jsx';
import { productsApi } from '../api/endpoints.js';
import { prefersReducedMotion } from '../utils/motion.js';
import './HomePage.css';

// The home page follows the Crema prototype (R.home): a full-screen video hero under the glass
// bar, five shop sections, two photo bands and the best sellers.
const HERO_VIDEOS = [
  'hero-beans-falling',
  'coffee-machines',
  'manual-brewers',
  'grinders',
  'text-bg-crema',
  'latte-art',
];
const SLIDE_MS = 8000;
const BEST_SELLER_COUNT = 4;

// The shop filters by one category at a time, so each section opens its main category.
const SECTIONS = [
  { name: 'Coffee Machines', image: 'machines', to: '/shop/espresso-machines' },
  { name: 'Manual Brewers', image: 'brewers', to: '/shop/french-press-moka' },
  { name: 'Grinders', image: 'grinders', to: '/shop/grinders' },
  { name: 'Coffee', image: 'coffee', to: '/shop/coffee' },
  { name: 'Accessories', image: 'accessories', to: '/shop/care-accessories' },
];

function byPopularity(first, second) {
  return second.popularity - first.popularity || first.id - second.id;
}

// play() returns a promise that rejects when the browser blocks autoplay; the poster then stays.
function playQuietly(video) {
  video.play()?.catch(() => {});
}

function HeroVideos({ moving }) {
  const [current, setCurrent] = useState(0);
  const videos = useRef([]);

  useEffect(() => {
    videos.current.forEach((video, index) => {
      if (!video) return;
      if (moving && index === current) playQuietly(video);
      else video.pause();
    });
  }, [current, moving]);

  useEffect(() => {
    if (!moving) return undefined;
    const timer = setInterval(() => setCurrent((index) => (index + 1) % HERO_VIDEOS.length), SLIDE_MS);
    return () => clearInterval(timer);
  }, [moving]);

  return (
    <div className="home-hero-media" aria-hidden="true">
      {HERO_VIDEOS.map((name, index) => (
        <video
          key={name}
          ref={(video) => {
            videos.current[index] = video;
          }}
          className={`home-hero-video${index === current ? ' home-hero-video-on' : ''}`}
          src={`/videos/${name}.mp4`}
          poster={`/videos/${name}.jpg`}
          muted
          playsInline
          loop
          preload={index < 2 ? 'auto' : 'metadata'}
        />
      ))}
      <div className="home-hero-shade" />
    </div>
  );
}

function Hero() {
  const [reduced] = useState(prefersReducedMotion);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const hero = useRef(null);

  // Videos stop while the hero is scrolled away.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !hero.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.15 });
    observer.observe(hero.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={hero} className="home-hero" aria-label="Welcome">
      <HeroVideos moving={!reduced && !paused && onScreen} />
      <GlassPane radius={18} wobble className="home-hero-box">
        <div className="home-hero-text">
          <h1>Make the coffee you&apos;d queue for.</h1>
          <p>Espresso machines, grinders, manual brewers and fresh beans. Everything between the bean and the cup.</p>
          <div className="home-actions">
            <Link to="/shop/espresso-machines" className="btn btn-primary">
              Shop machines
            </Link>
            <Link to="/shop/coffee" className="btn btn-secondary">
              Shop coffee
            </Link>
          </div>
        </div>
      </GlassPane>
      {!reduced && (
        <GlassPane radius={12} className="home-hero-pause">
          <button
            type="button"
            className="home-hero-pause-button"
            aria-label={paused ? 'Play the video' : 'Pause the video'}
            aria-pressed={paused}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? <Play size={20} strokeWidth={1.6} /> : <Pause size={20} strokeWidth={1.6} />}
          </button>
        </GlassPane>
      )}
    </section>
  );
}

export default function HomePage() {
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [reduced] = useState(prefersReducedMotion);

  useEffect(() => {
    let stale = false;
    setStatus('loading');
    productsApi
      .list()
      .then((data) => {
        if (stale) return;
        setProducts(data.products);
        setStatus('ready');
      })
      .catch((err) => {
        if (stale) return;
        setError(err.message);
        setStatus('error');
      });
    return () => {
      stale = true;
    };
  }, [attempt]);

  const bestSellers = [...products].sort(byPopularity).slice(0, BEST_SELLER_COUNT);

  return (
    <div className="home">
      <Hero />

      <section className="container home-section">
        <h2>Shop by section</h2>
        <div className="home-sections">
          {SECTIONS.map((section) => (
            <Link key={section.to} to={section.to} className="home-tile">
              <span className="home-tile-photo">
                <img src={`/images/home/${section.image}.jpg`} alt="" loading="lazy" />
              </span>
              <h3 className="home-tile-name">{section.name}</h3>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-band" aria-label="Brewing at home">
        <video
          className="home-band-video"
          src="/videos/milk-pour.mp4"
          poster="/videos/milk-pour.jpg"
          autoPlay={!reduced}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
        />
        <div className="home-band-text">
          <h2>Café quality, at your counter.</h2>
          <p>
            Everything we sell is something we would use behind a bar: machines, grinders, brewers and beans, chosen to
            work together.
          </p>
          <Link to="/about" className="btn btn-secondary">
            About us
          </Link>
        </div>
      </section>

      <div className="container">
        <section className="home-cups" aria-label="How do you take it?">
          <img
            className="home-cups-photo"
            src="/images/home/cup-colours-zoom.jpg"
            alt="Nine cups of coffee in a grid, from light milky coffee to black espresso"
            loading="lazy"
          />
          <GlassPane radius={18} className="home-cups-box">
            <div className="home-cups-text">
              <h2>How do you take it?</h2>
              <p>
                From a pale flat white to a black ristretto, it starts with the beans. Light roasts taste brighter and
                fruitier, dark roasts heavier and more chocolatey.
              </p>
              <Link to="/shop/coffee" className="btn btn-primary">
                Find your coffee
              </Link>
            </div>
          </GlassPane>
        </section>
      </div>

      {status === 'loading' && (
        <section className="container home-section empty-state">
          <h3>Loading products</h3>
          <p className="muted">This only takes a moment.</p>
        </section>
      )}

      {status === 'error' && (
        <section className="container home-section empty-state">
          <h3>Something went wrong</h3>
          <p className="muted">{error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setAttempt((count) => count + 1)}>
            Try again
          </button>
        </section>
      )}

      {status === 'ready' && (
        <section className="container home-section">
          <div className="home-section-head">
            <h2>What people are buying</h2>
            <Link to="/shop" className="text-link">
              See everything
            </Link>
          </div>
          <div className="product-grid">
            {bestSellers.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
