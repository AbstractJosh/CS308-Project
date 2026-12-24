import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Heart, Menu, Search, ShoppingCart, User, X } from 'lucide-react';
import { wishlistApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { homeFor } from '../utils/roleHome.js';
import { SECTIONS, sectionPath } from '../utils/sections.js';
import { onWishlistChanged } from '../utils/wishlistEvents.js';
import { staffMenu } from '../pages/admin/adminMenu.js';
import './Header.css';

const ICON_PROPS = { size: 20, strokeWidth: 1.5 };

export default function Header() {
  const { user } = useAuth();
  const { cart } = useCart();
  // SCRUM-135: guests and customers get Home and the five shop sections. Staff get their own
  // work pages in the same bar (staffMenu) and no shopping links, because they cannot buy.
  const isStaff = Boolean(user) && user.role !== 'CUSTOMER';
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const isCustomer = user?.role === 'CUSTOMER';
  const [wishlistCount, setWishlistCount] = useState(0);

  useEffect(() => {
    if (!isCustomer) {
      setWishlistCount(0);
      return;
    }
    let stale = false;
    wishlistApi
      .list()
      .then((data) => {
        if (stale) return;
        setWishlistCount(data.products.length);
      })
      .catch(() => {
        if (stale) return;
        setWishlistCount(0);
      });
    return () => {
      stale = true;
    };
  }, [isCustomer, pathname]);

  useEffect(() => onWishlistChanged(setWishlistCount), []);

  function handleSearch(event) {
    event.preventDefault();
    const term = query.trim();
    navigate(term ? `/search?q=${encodeURIComponent(term)}` : '/shop');
    setSearchOpen(false);
    setMenuOpen(false);
    setQuery('');
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  // A section is active on its own page: /shop/<key> (SCRUM-158) or /shop?section=<key> until then.
  function sectionActive(key) {
    if (pathname === `/shop/${key}`) return true;
    return pathname === '/shop' && new URLSearchParams(search).get('section') === key;
  }

  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Link to={isStaff ? homeFor(user.role) : '/'} className="site-logo" onClick={closeMenu}>
          <span className="site-logo-name">CREMA &amp; CO.</span>
          <span className="site-logo-tagline">COFFEE · MACHINES · CARE</span>
        </Link>

        <nav className={`site-nav${menuOpen ? ' site-nav-open' : ''}`} aria-label="Main">
          {isStaff ? (
            staffMenu(user.role).map((item) => (
              <NavLink key={item.to} to={item.to} className="site-nav-link" onClick={closeMenu}>
                {item.label}
              </NavLink>
            ))
          ) : (
            <>
              <NavLink to="/" end className="site-nav-link" onClick={closeMenu}>
                Home
              </NavLink>
              {SECTIONS.map((section) => (
                <Link
                  key={section.key}
                  to={sectionPath(section.key)}
                  className={`site-nav-link${sectionActive(section.key) ? ' active' : ''}`}
                  aria-current={sectionActive(section.key) ? 'page' : undefined}
                  onClick={closeMenu}
                >
                  {section.label}
                </Link>
              ))}
              {user && (
                <NavLink to="/wishlist" className="site-nav-link site-nav-wishlist" onClick={closeMenu}>
                  Wishlist
                </NavLink>
              )}
            </>
          )}
        </nav>

        <div className="site-actions">
          <button
            type="button"
            className="site-icon-button"
            aria-label="Search"
            aria-expanded={searchOpen}
            onClick={() => setSearchOpen((open) => !open)}
          >
            <Search {...ICON_PROPS} />
          </button>
          <Link to={user ? '/profile' : '/login'} className="site-icon-button" aria-label="Account" onClick={closeMenu}>
            <User {...ICON_PROPS} />
          </Link>
          {isCustomer && (
            <Link
              to="/wishlist"
              className="site-icon-button site-wishlist-button"
              aria-label="Wishlist"
              onClick={closeMenu}
            >
              <Heart {...ICON_PROPS} />
              {wishlistCount > 0 && (
                <span className="site-wishlist-count" aria-hidden="true" data-testid="wishlist-count">
                  {wishlistCount > 99 ? '99+' : wishlistCount}
                </span>
              )}
            </Link>
          )}
          {!isStaff && (
            <Link to="/cart" className="site-icon-button site-cart-button" aria-label="Cart" onClick={closeMenu}>
              <ShoppingCart {...ICON_PROPS} />
              {/* SCRUM-71: number of units in the cart (handbook 9.6) */}
              {cart.itemCount > 0 && (
                <span className="site-cart-count" aria-hidden="true" data-testid="cart-count">
                  {cart.itemCount > 99 ? '99+' : cart.itemCount}
                </span>
              )}
            </Link>
          )}
          <button
            type="button"
            className="site-icon-button site-menu-button"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X {...ICON_PROPS} /> : <Menu {...ICON_PROPS} />}
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="site-search">
          <form className="container site-search-form" role="search" onSubmit={handleSearch}>
            <input
              className="input"
              type="search"
              name="q"
              placeholder="Search products"
              aria-label="Search products"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              Search
            </button>
          </form>
        </div>
      )}
    </header>
  );
}
