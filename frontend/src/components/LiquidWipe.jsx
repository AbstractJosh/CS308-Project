import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { wipeKeyframes } from '../utils/liquid.js';
import { prefersReducedMotion } from '../utils/motion.js';
import './LiquidWipe.css';

const WIPE_MS = 950;
const LANDED_MS = 130; // the wipe starts this far in, with a small drop: the very first bit is too slow to see

const isHome = (path) => path === '/';
const isShop = (path) => path === '/shop' || path.startsWith('/shop/');

const MAX_WAIT_MS = 250; // for each of the two waits below, so a slow server cannot hold the wipe up

// Both waits happen before the drop is seen: once it is there, it must not stop moving.
// First: the new page has its products (it says aria-busy until then).
function pageLoaded() {
  return new Promise((resolve) => {
    const start = performance.now();
    (function check() {
      const busy = document.querySelector('.app-main [aria-busy="true"]');
      if (!busy || performance.now() - start > MAX_WAIT_MS) resolve();
      else setTimeout(check, 4); // not a frame: the browser draws none while it waits for the page
    })();
  });
}

// Then: it is drawn, and frames come quickly again (three in a row).
function steadyFrames() {
  return new Promise((resolve) => {
    const start = performance.now();
    let before = start;
    let quick = 0;
    requestAnimationFrame(function check() {
      const now = performance.now();
      quick = now - before < 24 ? quick + 1 : 0;
      before = now;
      if (quick >= 3 || now - start > MAX_WAIT_MS) resolve();
      else requestAnimationFrame(check);
    });
  });
}

// Between the home page and the shop, the new page spreads out of the pressed link like a drop of
// liquid. Every link to the other page does it, so the links themselves need no change. Browsers
// without view transitions, and people who asked for less motion, just get the new page.
// Must stand after <ScrollToTop />: its effect has to scroll the new page before the wipe starts.
export default function LiquidWipe() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const pageIsReady = useRef(null);
  const latest = useRef(null);

  useEffect(() => {
    const opened = pageIsReady.current;
    pageIsReady.current = null;
    if (opened) pageLoaded().then(opened);
    // Set by a wipe, and kept while that page is open: taking it away would replay the entrance.
    if (!isHome(pathname) && !isShop(pathname)) delete document.documentElement.dataset.wiped;
  }, [pathname]);

  useEffect(() => {
    function onClick(event) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href]');
      if (!link || link.target || link.origin !== window.location.origin) return;
      const to = link.pathname;
      if (!((isHome(pathname) && isShop(to)) || (isShop(pathname) && isHome(to)))) return;
      if (!document.startViewTransition || prefersReducedMotion()) return;

      event.preventDefault(); // the router's <Link> then leaves the navigation to us
      let { clientX: x, clientY: y } = event;
      if (event.detail === 0) {
        // Pressed with the keyboard: there is no pointer, so start from the middle of the link.
        const box = link.getBoundingClientRect();
        x = box.left + box.width / 2;
        y = box.top + box.height / 2;
      }

      const root = document.documentElement;
      const wipe = document.startViewTransition(
        () =>
          new Promise((resolve) => {
            pageIsReady.current = resolve;
            root.dataset.wiped = 'running'; // see LiquidWipe.css
            navigate(to + link.search + link.hash);
          })
      );
      latest.current = wipe;
      let drops = [];
      let over = false;
      const tidy = () => {
        over = true;
        // Their last frame holds until the browser clears up, but must not reach into the next wipe.
        drops.forEach((drop) => drop.cancel());
        if (latest.current !== wipe) return;
        if (root.dataset.wiped) root.dataset.wiped = 'done';
        document.dispatchEvent(new Event('wipe-over'));
      };
      wipe.finished?.then(tidy, tidy);
      wipe.ready
        .then(() => {
          const { page, hole } = wipeKeyframes(x, y, window.innerWidth, window.innerHeight);
          const prepare = (clipPath, part) => {
            const pseudoElement = `::view-transition-${part}(root)`;
            const drop = root.animate({ clipPath }, { duration: WIPE_MS, fill: 'both', pseudoElement });
            drop.pause(); // paused, not absent: without any animation the browser ends the transition
            drop.currentTime = 15; // under a pixel wide, but drawn: the first cut-out of a visit is slow
            return drop;
          };
          drops = [prepare(page, 'new'), prepare(hole, 'old')];
          return steadyFrames();
        })
        .then(() => {
          if (over) return;
          drops.forEach((drop) => {
            drop.currentTime = LANDED_MS;
            drop.play();
          });
        })
        .catch(() => {}); // skipped (a second click, a hidden tab): the new page simply shows
    }
    // Capture: before React's own handler on the link.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [pathname, navigate]);

  return null;
}
