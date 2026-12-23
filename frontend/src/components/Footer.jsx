import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { SECTIONS, sectionPath } from '../utils/sections.js';
import './Footer.css';

// SCRUM-135: three columns (Shop, Your account, Help) for guests and customers.
// Staff see no footer: they only use their work pages.
// The Help pages come with Ulukan's SCRUM-164.
const HELP_LINKS = [
  { to: '/help', label: 'Delivery' },
  { to: '/help/returns', label: 'Returns and refunds' },
  { to: '/help/payment', label: 'Payment and invoices' },
  { to: '/about', label: 'About us' },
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

function FooterColumn({ title, links }) {
  return (
    <nav className="site-footer-column" aria-label={title}>
      <h2 className="site-footer-heading">{title}</h2>
      {links.map((link) => (
        <Link key={link.to} to={link.to} className="site-footer-link">
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

export default function Footer() {
  const { user } = useAuth();
  if (user && user.role !== 'CUSTOMER') return null;

  const shopLinks = SECTIONS.map((section) => ({ to: sectionPath(section.key), label: section.label }));

  return (
    <footer className="site-footer">
      <div className="container site-footer-columns">
        <FooterColumn title="Shop" links={shopLinks} />
        <FooterColumn title="Your account" links={user ? CUSTOMER_LINKS : GUEST_LINKS} />
        <FooterColumn title="Help" links={HELP_LINKS} />
      </div>
      <div className="container site-footer-inner">
        <Link to="/" className="site-footer-logo">
          <span className="site-footer-name">CREMA &amp; CO.</span>
          <span className="site-footer-tagline">COFFEE · MACHINES · CARE</span>
        </Link>
        <p className="muted site-footer-note">CS308 Software Engineering · Team 10 · Sabancı University</p>
      </div>
    </footer>
  );
}
