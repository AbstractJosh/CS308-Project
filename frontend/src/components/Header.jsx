import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import GlassBar from './GlassBar.jsx';
import { wishlistApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { homeFor } from '../utils/roleHome.js';
import { SECTIONS, sectionPath } from '../utils/sections.js';
import { onWishlistChanged } from '../utils/wishlistEvents.js';
import { staffMenu } from '../pages/admin/adminMenu.js';
import './Header.css';

// The top bar, new look (feature/new-ui): Neslihan's lab bar (/lab) on the real routes.
// A floating bar of Apple-style liquid glass: clear toward the rim, where GlassBar bends what
// scrolls under it (Chrome and Edge), and milky in the middle so the words stay readable over
// dark photos and video. Under the open page sits a "drop" (the pill). The drop
// slides with a little stretch when you go to another page, and stretches from the
// magnifier into the search field when search opens, while the sections stay visible.

const ICON_PROPS = { size: 18, strokeWidth: 1.6 };

// How far the pill reaches past a menu word on each side. Icons are round 40px buttons,
// so there the pill is exactly the icon's size and becomes a circle.
const PILL_PAD = 14;

// The open search field: up to SEARCH_WIDTH wide, stopping SEARCH_GAP before the menu so
// the sections stay visible. Only when that leaves less than SEARCH_MIN_WIDTH (narrow
// windows) does it cover the menu, which then fades out. On a phone, where even that is too
// short, it also takes the logo's place.
const SEARCH_WIDTH = 280;
const SEARCH_MIN_WIDTH = 160;
const SEARCH_GAP = 16;
const SEARCH_PHONE_MIN = 150;

// Which bar item the pill sits under, from the address: a menu link ('/admin/stock',
// 'section:coffee', '/'), an icon ('cart', 'wishlist', 'account') or null.
function activeItem(pathname, search, menuPaths) {
  if (menuPaths.includes(pathname)) return pathname;
  const sectionKey =
    SECTIONS.find((section) => pathname === `/shop/${section.key}`)?.key ??
    (pathname === '/shop' ? new URLSearchParams(search).get('section') : null);
  if (sectionKey && SECTIONS.some((section) => section.key === sectionKey)) return `section:${sectionKey}`;
  if (pathname === '/cart') return 'cart';
  if (pathname === '/wishlist') return 'wishlist';
  if (pathname === '/profile' || pathname === '/login') return 'account';
  return null;
}

// The pill: where it sits and whether it is sliding. Copied from the lab (LabPage.jsx).
function useNavPill(activeKey, searchOpen) {
  const itemRefs = useRef({});
  const [pill, setPill] = useState({
    x: 0,
    width: 0,
    visible: false,
    moving: false,
    instant: false,
    coversMenu: false,
    coversLogo: false,
  });
  const previous = useRef(activeKey);

  useLayoutEffect(() => {
    function place() {
      const item = itemRefs.current[activeKey];
      const bar = item?.closest('.site-bar');
      const itemBox = item?.getBoundingClientRect();
      // Nothing chosen, or the item is hidden (the menu folds away on narrow screens):
      // hide the pill instead of letting it jump to the left edge with no width.
      if (!item || !bar || !itemBox.width) {
        setPill((current) => ({ ...current, visible: false }));
        previous.current = activeKey;
        return;
      }
      const pad = item.classList.contains('site-icon-button') ? 0 : PILL_PAD;
      let left = itemBox.left - pad;
      let width = itemBox.width + pad * 2;
      let coversMenu = false;
      let coversLogo = false;
      if (activeKey === 'search' && searchOpen) {
        const logoRight = bar.querySelector('.site-logo').getBoundingClientRect().right;
        const navBox = bar.querySelector('.site-nav').getBoundingClientRect();
        const menuRight = navBox.width > 0 && navBox.height < 60 ? navBox.right : logoRight;
        left = Math.max(itemBox.right - SEARCH_WIDTH, menuRight + SEARCH_GAP);
        if (itemBox.right - left < SEARCH_MIN_WIDTH) {
          coversMenu = true;
          left = Math.max(itemBox.right - SEARCH_WIDTH, logoRight + SEARCH_GAP);
        }
        if (itemBox.right - left < SEARCH_PHONE_MIN) {
          coversLogo = true;
          left = Math.max(itemBox.right - SEARCH_WIDTH, bar.getBoundingClientRect().left + 8);
        }
        width = itemBox.right - left;
      }
      // It only slides from one chosen item to another; on first appearance or a resize
      // it is put straight in place, so it never grows in from the left edge.
      const isMove = previous.current !== null && previous.current !== activeKey;
      setPill({
        x: left - bar.getBoundingClientRect().left,
        width,
        visible: true,
        moving: isMove,
        instant: !isMove,
        coversMenu,
        coversLogo,
      });
      previous.current = activeKey;
    }
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [activeKey, searchOpen]);

  // the stretch only lasts while it travels
  useEffect(() => {
    if (!pill.moving) return undefined;
    const timer = setTimeout(() => setPill((current) => ({ ...current, moving: false })), 420);
    return () => clearTimeout(timer);
  }, [pill.moving, pill.x]);

  return { itemRefs, pill };
}

export default function Header() {
  const { user } = useAuth();
  const { cart } = useCart();
  // SCRUM-135: guests and customers get Home and the five shop sections. Staff get their own
  // work pages in the same bar (staffMenu) and no shopping links, because they cannot buy.
  const isStaff = Boolean(user) && user.role !== 'CUSTOMER';
  const isCustomer = user?.role === 'CUSTOMER';
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [wishlistCount, setWishlistCount] = useState(0);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const headerRef = useRef(null);

  const menu = isStaff
    ? staffMenu(user.role).map((item) => ({ key: item.to, to: item.to, label: item.label }))
    : [
        { key: '/', to: '/', label: 'Home' },
        ...SECTIONS.map((section) => ({ key: `section:${section.key}`, to: sectionPath(section.key), label: section.label })),
      ];
  const pageItem = activeItem(pathname, search, menu.filter((item) => item.key.startsWith('/')).map((item) => item.key));
  const { itemRefs, pill } = useNavPill(searchOpen ? 'search' : pageItem, searchOpen);

  useEffect(() => {
    if (!isCustomer) {
      setWishlistCount(0);
      return;
    }
    let stale = false;
    wishlistApi
      .list()
      .then((data) => !stale && setWishlistCount(data.products.length))
      .catch(() => !stale && setWishlistCount(0));
    return () => {
      stale = true;
    };
  }, [isCustomer, pathname]);

  useEffect(() => onWishlistChanged(setWishlistCount), []);

  // Escape or a click outside the bar closes the search field and the phone menu.
  useEffect(() => {
    if (!searchOpen && !menuOpen) return undefined;
    function onPointer(event) {
      if (!headerRef.current?.contains(event.target)) closeAll();
    }
    function onKey(event) {
      if (event.key === 'Escape') closeAll();
    }
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [searchOpen, menuOpen]);

  function closeAll() {
    setSearchOpen(false);
    setMenuOpen(false);
    setQuery('');
  }

  function toggleSearch() {
    if (searchOpen) {
      closeAll();
      return;
    }
    setMenuOpen(false);
    setSearchOpen(true);
  }

  function handleSearch(event) {
    event.preventDefault();
    const term = query.trim();
    navigate(term ? `/shop?q=${encodeURIComponent(term)}` : '/shop');
    closeAll();
  }

  // what every pill stop shares: a ref so the pill can measure it
  function pillStop(key) {
    return (element) => {
      itemRefs.current[key] = element;
    };
  }

  const barClass = [
    'site-bar',
    searchOpen ? 'is-searching' : '',
    searchOpen && pill.coversMenu ? 'covers-menu' : '',
    searchOpen && pill.coversLogo ? 'covers-logo' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="site-header-space">
      <div className="site-header-wrap" ref={headerRef}>
        {/* strength: how far the rim bends what is under it; bezel: how wide the bending rim is */}
        <GlassBar as="header" className={barClass} strength={60} bezel={26}>
          {/* The pill is a decoration: hidden from screen readers, it ignores clicks. It moves
              with the CSS `translate` property, which the browser applies after the stretch
              (`scale`), so it stretches around its own centre (see the lab). */}
          <span
            className={`site-pill${pill.visible ? ' is-visible' : ''}${pill.moving ? ' is-moving' : ''}${pill.instant ? ' is-instant' : ''}`}
            aria-hidden="true"
            style={{ width: pill.width, translate: `${pill.x}px 0` }}
          />

          {/* The search field sits inside the stretched pill, left of the magnifier. */}
          {searchOpen && (
            <form
              className="site-search"
              role="search"
              onSubmit={handleSearch}
              style={{ width: Math.max(pill.width - 40 - PILL_PAD, 0), translate: `${pill.x + PILL_PAD}px 0` }}
            >
              <input
                type="search"
                name="q"
                autoFocus
                placeholder="Search coffee and machines"
                aria-label="Search products"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button type="submit" className="site-search-submit" aria-label="Search">
                <Search {...ICON_PROPS} />
              </button>
            </form>
          )}

          <Link to={isStaff ? homeFor(user.role) : '/'} className="site-logo" onClick={closeAll}>
            Crema &amp; Co.
          </Link>

          <nav className={`site-nav${menuOpen ? ' site-nav-open' : ''}`} aria-label="Main">
            {menu.map((item) => {
              const active = item.key === pageItem;
              return (
                <Link
                  key={item.key}
                  ref={pillStop(item.key)}
                  to={item.to}
                  className={`site-nav-link${active ? ' active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={closeAll}
                >
                  {item.label}
                </Link>
              );
            })}
            {isCustomer && (
              <Link to="/wishlist" className="site-nav-link site-nav-wishlist" onClick={closeAll}>
                Wishlist
              </Link>
            )}
          </nav>

          <div className="site-actions">
            {/* onMouseDown: while the field is open, pressing the magnifier must not take the
                focus away from the field first */}
            <button
              type="button"
              ref={pillStop('search')}
              className="site-icon-button"
              aria-label="Search"
              aria-expanded={searchOpen}
              onClick={toggleSearch}
              onMouseDown={(event) => searchOpen && event.preventDefault()}
            >
              <Search {...ICON_PROPS} />
            </button>
            <Link
              ref={pillStop('account')}
              to={user ? '/profile' : '/login'}
              className="site-icon-button"
              aria-label="Account"
              onClick={closeAll}
            >
              <User {...ICON_PROPS} />
            </Link>
            {isCustomer && (
              <Link
                ref={pillStop('wishlist')}
                to="/wishlist"
                className="site-icon-button site-wishlist-button"
                aria-label="Wishlist"
                onClick={closeAll}
              >
                <Heart {...ICON_PROPS} />
                {wishlistCount > 0 && (
                  <span className="site-count" aria-hidden="true" data-testid="wishlist-count">
                    {wishlistCount > 99 ? '99+' : wishlistCount}
                  </span>
                )}
              </Link>
            )}
            {!isStaff && (
              <Link ref={pillStop('cart')} to="/cart" className="site-icon-button site-cart-button" aria-label="Cart" onClick={closeAll}>
                <ShoppingBag {...ICON_PROPS} />
                {/* SCRUM-71: number of units in the cart (handbook 9.6) */}
                {cart.itemCount > 0 && (
                  <span className="site-count site-cart-count" aria-hidden="true" data-testid="cart-count">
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
                setSearchOpen(false);
                setMenuOpen((open) => !open);
              }}
            >
              {menuOpen ? <X {...ICON_PROPS} /> : <Menu {...ICON_PROPS} />}
            </button>
          </div>
        </GlassBar>
      </div>
    </div>
  );
}
