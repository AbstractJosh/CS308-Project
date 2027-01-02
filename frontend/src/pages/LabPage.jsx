import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, ShoppingBag } from 'lucide-react';
import AsciiPortafilter from '../components/AsciiPortafilter.jsx';
import GlassBar from '../components/GlassBar.jsx';
import { useCart } from '../context/CartContext.jsx';
import './LabPage.css';

// Design lab (SCRUM-136): the "Crema" direction on one page, so the team can judge it
// in a real browser before any other page changes. Not linked from the menu.

// The five shop sections from Nes's page plan. In the lab a click only moves the pill.
// The backend has no "coffee-machines", "manual-brewers" or "accessories" category yet,
// so these addresses only work in the real shop once those groups exist.
const NAV = [
  { label: 'Coffee Machines', to: '/shop/coffee-machines' },
  { label: 'Manual Brewers', to: '/shop/manual-brewers' },
  { label: 'Grinders', to: '/shop/grinders' },
  { label: 'Coffee', to: '/shop/coffee' },
  { label: 'Accessories', to: '/shop/accessories' },
];

// How far the pill reaches past a menu word on each side. Icons are already round
// 40px buttons, so there the pill is exactly the icon's size and becomes a circle.
const PILL_PAD = 14;

// When search is open the pill stretches left from the magnifier into a field up to this
// wide. It stops 16px before the menu, so the sections stay visible. Only when that would
// leave a field shorter than SEARCH_MIN_WIDTH (narrow windows) does it cover the menu,
// stopping 16px before the logo instead, and the menu fades out.
const SEARCH_WIDTH = 280;
const SEARCH_MIN_WIDTH = 180;
const SEARCH_GAP = 16;

// The glass pill in the header: it sits under the item you chose (a menu link, search or
// the basket) and only moves when you choose another, sliding over with a little stretch,
// like a drop of liquid moving between the items (iOS-style tab bar).
// `activeKey` names the chosen item ('/shop/coffee', 'search', 'cart'), or null for none.
// `searchOpen` stretches the pill on the search icon into the search field.
function useNavPill(activeKey, searchOpen) {
  const itemRefs = useRef({});
  const [pill, setPill] = useState({
    x: 0,
    width: 0,
    visible: false,
    moving: false,
    instant: false,
    coversMenu: false, // true when the open search field had to cover the menu
  });
  const previous = useRef(activeKey);

  useLayoutEffect(() => {
    function place() {
      const item = itemRefs.current[activeKey];
      const header = item?.closest('.lab-header');
      const itemBox = item?.getBoundingClientRect();
      // Nothing chosen, or the item is hidden (the menu is hidden on small screens):
      // hide the pill instead of letting it jump to the left edge with no width.
      if (!item || !header || itemBox.width === 0) {
        setPill((current) => ({ ...current, visible: false }));
        return;
      }
      const pad = item.classList.contains('lab-icon') ? 0 : PILL_PAD;
      let left = itemBox.left - pad;
      let width = itemBox.width + pad * 2;
      let coversMenu = false;
      // open search: keep the right edge on the magnifier and stretch to the left
      if (activeKey === 'search' && searchOpen) {
        const logoRight = header.querySelector('.lab-logo').getBoundingClientRect().right;
        const navBox = header.querySelector('.lab-nav').getBoundingClientRect();
        // the menu is hidden on small screens (width 0): then only the logo is in the way
        const menuRight = navBox.width > 0 ? navBox.right : logoRight;
        left = Math.max(itemBox.right - SEARCH_WIDTH, menuRight + SEARCH_GAP);
        if (itemBox.right - left < SEARCH_MIN_WIDTH) {
          coversMenu = true;
          left = Math.max(itemBox.right - SEARCH_WIDTH, logoRight + SEARCH_GAP);
        }
        width = itemBox.right - left;
      }
      // It only slides when you go from one chosen item to another. Every other time
      // (first appearance, window resize) it is put straight in place, so it never
      // slides and grows in from the left edge.
      const isMove = previous.current !== null && previous.current !== activeKey;
      setPill({
        // the pill lives in the header, so measure from the header's left edge
        x: left - header.getBoundingClientRect().left,
        width,
        visible: true,
        moving: isMove,
        instant: !isMove,
        coversMenu,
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

function LabHeader() {
  const { cart } = useCart();
  const { pathname } = useLocation();
  const count = cart.itemCount;
  const navigate = useNavigate();
  const [active, setActive] = useState(() => NAV.find((item) => pathname.startsWith(item.to))?.to ?? null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const beforeSearch = useRef(null); // the item the pill goes back to when search closes
  const { itemRefs, pill } = useNavPill(active, searchOpen);

  // Lab only: the shop pages still use the old header, so here a click just moves the pill
  // and stays on this page. In the real header the active item comes from the address.
  function choose(event, key) {
    event.preventDefault();
    setActive(key);
  }

  function openSearch(event) {
    event.preventDefault();
    if (searchOpen) return;
    beforeSearch.current = active;
    setActive('search');
    setSearchOpen(true);
  }

  // Escape, or clicking anywhere else: empty the field and send the pill back
  function closeSearch() {
    setSearchOpen(false);
    setQuery('');
    setActive(beforeSearch.current);
  }

  // Enter: show the results on the shop page (it reads ?q=), which leaves the lab
  function submitSearch(event) {
    event.preventDefault();
    const text = query.trim();
    if (text) navigate(`/shop?q=${encodeURIComponent(text)}`);
  }

  // what every pill stop shares: a ref so the pill can measure it, the active state and the click
  function stopProps(key, className = '') {
    return {
      ref: (element) => {
        itemRefs.current[key] = element;
      },
      className: `${className} ${key === active ? 'is-active' : ''}`.trim(),
      'aria-current': key === active ? 'page' : undefined,
      onClick: (event) => choose(event, key),
    };
  }

  return (
    <div className="lab-header-wrap">
      <GlassBar
        as="header"
        className={`lab-header ${searchOpen ? 'is-searching' : ''} ${searchOpen && pill.coversMenu ? 'covers-menu' : ''}`}
        strength={34}
        bezel={22}
      >
        {/* The pill is a plain decoration: hidden from screen readers, it ignores clicks.
            It is moved with the CSS `translate` property, not `transform: translateX()`.
            The browser applies `translate` after the stretch (`scale`), so the pill
            stretches around its own centre. With `transform` the stretch also scaled the
            distance from the bar's left edge, pushing the pill to the right in every
            move: going right it overshot twice as far as going left. */}
        <span
          className={`lab-nav-pill ${pill.visible ? 'is-visible' : ''} ${pill.moving ? 'is-moving' : ''} ${pill.instant ? 'is-instant' : ''}`}
          aria-hidden="true"
          style={{ width: pill.width, translate: `${pill.x}px 0` }}
        />
        {/* The search field sits inside the stretched pill, left of the magnifier
            (the last 40px of the pill). It only exists while search is open. */}
        {searchOpen && (
          <form
            className="lab-search"
            role="search"
            onSubmit={submitSearch}
            style={{ width: Math.max(pill.width - 40 - PILL_PAD, 0), translate: `${pill.x + PILL_PAD}px 0` }}
          >
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') closeSearch();
              }}
              onBlur={closeSearch}
              placeholder="Search coffee and machines"
              aria-label="Search the shop"
            />
          </form>
        )}
        <Link to="/" className="lab-logo">
          Crema &amp; Co.
        </Link>
        <nav className="lab-nav" aria-label="Main">
          {NAV.map((item) => (
            <Link key={item.to} to={item.to} {...stopProps(item.to)}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="lab-actions">
          {/* onMouseDown: while the field is open, pressing the magnifier must not take the
              focus away from the field (that would close search and open it again) */}
          <Link
            to="/shop"
            aria-label="Search the shop"
            aria-expanded={searchOpen}
            {...stopProps('search', 'lab-icon')}
            onClick={openSearch}
            onMouseDown={(event) => {
              if (searchOpen) event.preventDefault();
            }}
          >
            <Search size={18} strokeWidth={1.6} />
          </Link>
          <Link to="/cart" aria-label={`Cart, ${count} items`} {...stopProps('cart', 'lab-icon')}>
            <ShoppingBag size={18} strokeWidth={1.6} />
            {count > 0 && <span className="lab-count">{count}</span>}
          </Link>
        </div>
      </GlassBar>
    </div>
  );
}

function GlassButton({ to, tone = 'clear', children }) {
  return (
    <GlassBar as={Link} to={to} className={`lab-button lab-button-${tone}`}>
      {children}
    </GlassBar>
  );
}

// The home page story: five chapters that follow the five shop sections, from the bean
// to the cup. Most chapters play a short loop of Nes's own slow-motion footage (filmed
// with a friend, cut from one iMovie export into frontend/public/videos/lab/). Chapter 03
// has no moka pot shot yet, so it shows a STAND-IN product photo that drifts as you scroll.
const CHAPTERS = [
  {
    number: '01',
    title: 'It starts with a bean.',
    text: 'Coffee grows as small red cherries on hillsides near the equator. Inside each one are two beans, roasted until they turn brown and smell like coffee.',
    button: { to: '/shop/coffee', label: 'Shop coffee' },
    video: { src: '/videos/lab/01-beans.mp4', poster: '/videos/lab/01-beans.jpg', alt: 'Roasted coffee beans falling in slow motion' },
  },
  {
    number: '02',
    title: 'Grind it fresh.',
    text: 'Ground coffee loses most of its smell within minutes. A good grinder gives every cup the same even grind, just before you brew.',
    button: { to: '/shop/grinders', label: 'Shop grinders' },
    video: { src: '/videos/lab/02-grinder.mp4', poster: '/videos/lab/02-grinder.jpg', alt: 'Beans in a grinder, then freshly ground coffee' },
  },
  {
    number: '03',
    title: 'Brew it by hand.',
    text: 'A moka pot or a French press needs no power, only hot water and a few minutes, and makes a full, honest cup.',
    button: { to: '/shop/manual-brewers', label: 'Shop manual brewers' },
    photo: { src: '/images/products/CRM-FP-5001/01.jpg', alt: 'A moka pot' },
  },
  {
    number: '04',
    title: 'Or pull a proper espresso.',
    text: 'Nine bars of pressure, about 25 seconds, and a layer of crema on top. Every machine is set up and tested before it ships.',
    button: { to: '/shop/coffee-machines', label: 'Shop coffee machines' },
    video: { src: '/videos/lab/04-espresso.mp4', poster: '/videos/lab/04-espresso.jpg', alt: 'Espresso dripping from a portafilter' },
  },
  {
    number: '05',
    title: 'Serve it well.',
    text: 'The right cup keeps it hot and shows off the crema, and the right tools keep your machine clean for years.',
    button: { to: '/shop/accessories', label: 'Shop accessories' },
    video: { src: '/videos/lab/05-cup.mp4', poster: '/videos/lab/05-cup.jpg', alt: 'Espresso poured into milk, then the foam of a latte' },
  },
];

// Makes a photo drift while its chapter scrolls past: sets --drift on the element, from
// 0 (it just came in at the bottom of the window) to 1 (it is leaving at the top).
// The CSS turns that number into a slow zoom and a small parallax shift.
// Only works while the element is on screen, and not at all with reduced motion.
function useScrollDrift(ref) {
  useEffect(() => {
    const element = ref.current;
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let frame = 0;
    let visible = false;

    function update() {
      frame = 0;
      const box = element.getBoundingClientRect();
      const progress = (window.innerHeight - box.top) / (window.innerHeight + box.height);
      element.style.setProperty('--drift', Math.min(1, Math.max(0, progress)).toFixed(3));
    }

    // at most one update per screen refresh, however fast the scroll events come
    function onScroll() {
      if (visible && !frame) frame = requestAnimationFrame(update);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      onScroll();
    });
    observer.observe(element);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [ref]);
}

// A chapter's video: a short silent loop that plays only while it is on screen.
// With reduced motion it does not play at all: the poster (one still frame) stays.
function ChapterVideo({ video }) {
  const ref = useRef(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      // play() can be refused by the browser (e.g. power saving); then the poster just stays
      if (entry.isIntersecting) element.play().catch(() => {});
      else element.pause();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <figure className="lab-chapter-art lab-chapter-video">
      <video ref={ref} src={video.src} poster={video.poster} aria-label={video.alt} muted loop playsInline preload="metadata" />
    </figure>
  );
}

function ChapterPhoto({ photo, eager }) {
  const ref = useRef(null);
  useScrollDrift(ref);
  return (
    <figure className="lab-chapter-art" ref={ref}>
      {/* the first photo is on screen at once, the others load when they come close */}
      <img src={photo.src} alt={photo.alt} loading={eager ? 'eager' : 'lazy'} />
    </figure>
  );
}

// One chapter, built like the 404: on one side the video (or photo), on the other a big
// step number behind a glass box with the text and a button.
// `flip` puts the video or photo on the right instead of the left.
// `headingLevel` is 1 for the first chapter (it is the page's main heading), 2 after.
function StoryChapter({ chapter, headingLevel = 2, flip = false }) {
  const Heading = `h${headingLevel}`;
  const titleId = `lab-chapter-${chapter.number}`;
  return (
    <section className={`lab-chapter ${flip ? 'lab-chapter-flip' : ''}`} aria-labelledby={titleId}>
      {chapter.video ? (
        <ChapterVideo video={chapter.video} />
      ) : (
        <ChapterPhoto photo={chapter.photo} eager={headingLevel === 1} />
      )}
      <div className="lab-chapter-copy">
        {/* the number is decoration: the glass box below blurs and bends it, like the 404 */}
        <p className="lab-chapter-number" aria-hidden="true">
          {chapter.number}
        </p>
        <GlassBar className="lab-chapter-card" radius={24} strength={60}>
          <Heading id={titleId} className="lab-chapter-title">
            {chapter.title}
          </Heading>
          <p className="lab-chapter-text">{chapter.text}</p>
          <GlassButton to={chapter.button.to} tone="steel">
            {chapter.button.label}
          </GlassButton>
        </GlassBar>
      </div>
    </section>
  );
}

// The lab home page: the story of a cup of coffee. The chapters take turns: animation
// left in 01, 03 and 05, right in 02 and 04.
export default function LabPage() {
  useEffect(() => {
    document.body.classList.add('lab-mode');
    return () => document.body.classList.remove('lab-mode');
  }, []);

  return (
    <div className="lab">
      <LabHeader />
      {CHAPTERS.map((chapter, index) => (
        <StoryChapter
          key={chapter.number}
          chapter={chapter}
          headingLevel={index === 0 ? 1 : 2}
          flip={index % 2 === 1}
        />
      ))}
    </div>
  );
}

// Design lab: the 404 page with the ASCII portafilter on the left and a short
// terminal-style message on the right. Sidar's real NotFoundPage is not touched.
export function LabNotFoundPage() {
  useEffect(() => {
    document.body.classList.add('lab-mode');
    return () => document.body.classList.remove('lab-mode');
  }, []);

  return (
    <div className="lab">
      <LabHeader />
      <section className="lab-lost" aria-labelledby="lab-lost-title">
        <AsciiPortafilter className="lab-lost-art" tiltDegrees={60} />
        <div className="lab-lost-copy">
          {/* the big number sits behind a pane of liquid glass, which blurs and bends it */}
          <h1 id="lab-lost-title" className="lab-lost-code">
            404<span className="visually-hidden"> Page not found</span>
          </h1>
          <GlassBar className="lab-lost-card" radius={24} strength={60}>
            <p className="lab-lost-script">This page got lost in the grinder.</p>
            <p className="lab-lost-note">The link may be old, or the product is no longer sold.</p>
            <GlassButton to="/shop" tone="steel">
              Back to the shop
            </GlassButton>
          </GlassBar>
        </div>
      </section>
    </div>
  );
}

// Design lab: the four ways the portafilter can move, side by side, to pick one.
const SPINS = [
  { turn: -1, roll: -0.5, name: 'A', text: 'Turns counter-clockwise, rolls the other way' },
  { turn: -1, roll: 0.5, name: 'B', text: 'Turns counter-clockwise, rolls the same way' },
  { turn: 1, roll: -0.5, name: 'C', text: 'Turns clockwise, rolls the other way' },
  { turn: 1, roll: 0.5, name: 'D', text: 'Turns clockwise, rolls the same way' },
];

export function LabSpinPage() {
  useEffect(() => {
    document.body.classList.add('lab-mode');
    return () => document.body.classList.remove('lab-mode');
  }, []);

  return (
    <div className="lab">
      <LabHeader />
      <section className="lab-spins">
        {SPINS.map((spin) => (
          <figure key={spin.name}>
            <AsciiPortafilter turn={spin.turn} roll={spin.roll} />
            <figcaption>
              <strong>{spin.name}</strong> {spin.text}
            </figcaption>
          </figure>
        ))}
      </section>
    </div>
  );
}
