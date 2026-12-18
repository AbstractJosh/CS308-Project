import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Heart, Menu, Search, ShoppingCart, User, X } from 'lucide-react';
import { wishlistApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { homeFor } from '../utils/roleHome.js';
import { onWishlistChanged } from '../utils/wishlistEvents.js';
import GlassPane from './GlassPane.jsx';
import './Header.css';

const ICON_PROPS = { size: 20, strokeWidth: 1.5 };

export default function Header() {
  const { user } = useAuth();
  const { cart } = useCart();
  // SCRUM-150: staff get one link to their own area (Admin for managers, Support for the agent)
  // and no shopping links, because they cannot buy. Guests and customers keep the cart.
  const isStaff = Boolean(user) && user.role !== 'CUSTOMER';
  const staffLabel = user?.role === 'SUPPORT_AGENT' ? 'Support' : 'Admin';
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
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
    navigate(term ? `/shop?q=${encodeURIComponent(term)}` : '/shop');
    setSearchOpen(false);
    setMenuOpen(false);
    setQuery('');
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <header className="site-header">
      <GlassPane radius={999} className="site-bar">
        <div className="site-header-inner">
          <Link to="/" className="site-logo" onClick={closeMenu}>
            Crema &amp; Co.
          </Link>

          <nav className={`site-nav${menuOpen ? ' site-nav-open' : ''}`} aria-label="Main">
            <NavLink to="/" end className="site-nav-link" onClick={closeMenu}>
              Home
            </NavLink>
            <NavLink to="/shop" className="site-nav-link" onClick={closeMenu}>
              Shop
            </NavLink>
            {isCustomer && (
              <NavLink to="/orders" className="site-nav-link" onClick={closeMenu}>
                Orders
              </NavLink>
            )}
            {isCustomer && (
              <NavLink to="/wishlist" className="site-nav-link site-nav-wishlist" onClick={closeMenu}>
                Wishlist
              </NavLink>
            )}
            {isStaff && (
              <NavLink
                to={homeFor(user.role)}
                className={({ isActive }) => `site-nav-link${isActive || inAdmin ? ' active' : ''}`}
                onClick={closeMenu}
              >
                {staffLabel}
              </NavLink>
            )}
          </nav>

          <div className="site-actions">
            <button
              type="button"
              className="site-icon-button"
              aria-label="Search"
              aria-expanded={searchOpen}
              onClick={() => {
                setSearchOpen((open) => !open);
                setMenuOpen(false); // on a phone both panels open under the bar
              }}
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
              onClick={() => {
                setMenuOpen((open) => !open);
                setSearchOpen(false);
              }}
            >
              {menuOpen ? <X {...ICON_PROPS} /> : <Menu {...ICON_PROPS} />}
            </button>
          </div>
        </div>
      </GlassPane>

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
