import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { SECTIONS, sectionPath } from '../utils/sections.js';
import { OPEN_CHAT_EVENT } from './SupportChat.jsx';
import './Footer.css';

// SCRUM-135: Shop, Your account, Help and Crema & Co. columns for guests and customers.
// Staff see no footer: they only use their work pages.
const HELP_LINKS = [
  { to: '/help', label: 'Delivery' },
  { to: '/help/returns', label: 'Returns and refunds' },
  { to: '/help/payment', label: 'Payment and invoices' },
];

const CUSTOMER_LINKS = [
  { to: '/orders', label: 'Orders' },
  { to: '/wishlist', label: 'Wishlist' },
  { to: '/profile', label: 'Profile' },
];

const GUEST_LINKS = [
  { to: '/login', label: 'Log in' },
  { to: '/register', label: 'Create an account' },
  { to: '/cart', label: 'Cart' },
];

const CONTACT_EMAIL = 'hello@crema.example';

function FooterColumn({ title, links, before, after }) {
  return (
    <nav className="site-footer-column" aria-label={title}>
      <h2 className="site-footer-heading">{title}</h2>
      {before}
      {links.map((link) => (
        <Link key={link.to} to={link.to} className="site-footer-link">
          {link.label}
        </Link>
      ))}
      {after}
    </nav>
  );
}

// The beans video only loads and plays while the band is on screen,
// and not at all when the visitor asked for reduced motion (the still frame stays).
function useVideoWhenVisible() {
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

export default function Footer() {
  const { user } = useAuth();
  const videoRef = useVideoWhenVisible();
  if (user && user.role !== 'CUSTOMER') return null;

  const shopLinks = SECTIONS.map((section) => ({ to: sectionPath(section.key), label: section.label }));

  return (
    <footer className="site-footer">
      <div className="container site-footer-columns">
        <FooterColumn title="Shop" links={shopLinks} />
        <FooterColumn title="Your account" links={user ? CUSTOMER_LINKS : GUEST_LINKS} />
        <FooterColumn
          title="Help"
          links={HELP_LINKS}
          before={
            <button
              type="button"
              className="site-footer-link site-footer-button"
              onClick={() => window.dispatchEvent(new Event(OPEN_CHAT_EVENT))}
            >
              Chat with support
            </button>
          }
        />
        <FooterColumn
          title="Crema & Co."
          links={[{ to: '/about', label: 'About us' }]}
          after={
            <a href={`mailto:${CONTACT_EMAIL}`} className="site-footer-link">
              {CONTACT_EMAIL}
            </a>
          }
        />
      </div>

      <div className="container">
        <div className="site-footer-base">
          <span className="site-footer-legal">
            <Link to="/terms">Terms of sale</Link>
            <Link to="/privacy">Privacy</Link>
          </span>
          <span>CS308 Software Engineering · Team 10 · Sabancı University</span>
        </div>
      </div>

      <div className="site-footer-band">
        <video
          ref={videoRef}
          className="site-footer-video"
          src="/videos/home/footer-beans.mp4"
          poster="/videos/home/footer-beans.jpg"
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
        />
        <p className="site-footer-wordmark" aria-hidden="true">
          Crema &amp; Co.
        </p>
      </div>
    </footer>
  );
}
