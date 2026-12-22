import { useEffect } from 'react';
import { prefersReducedMotion } from '../utils/motion.js';

const GLIDE_MS = 95; // how long the page takes to cover about two thirds of what is left

// True when something under the pointer (chat messages, a long text field) scrolls by itself.
function scrollsInside(target) {
  for (let el = target; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  }
  return false;
}

// A mouse wheel moves the page in jumps of a whole notch; this glides through them instead.
// Touchpads, touch, keys and the scrollbar are left to the browser.
export default function SmoothScroll() {
  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    let frame = 0;
    let position = 0;
    let goal = 0;
    let before = 0;

    function glide(now) {
      // Something else moved the page (a new page, a key, the scrollbar): let go.
      if (Math.abs(window.scrollY - position) > 2) {
        frame = 0;
        return;
      }
      position += (goal - position) * (1 - Math.exp(-Math.max(now - before, 0) / GLIDE_MS));
      before = now;
      const arrived = Math.abs(goal - position) < 0.5;
      if (arrived) position = goal;
      window.scrollTo({ top: position, behavior: 'instant' });
      frame = arrived ? 0 : requestAnimationFrame(glide);
    }

    function onWheel(event) {
      if (event.defaultPrevented || event.ctrlKey || event.shiftKey || !event.deltaY || event.deltaX) return;
      // Wheel notches come in whole 120s; touchpads send finer steps and are smooth already.
      if (event.wheelDeltaY % 120 !== 0 || scrollsInside(event.target)) return;
      event.preventDefault();
      const notch = event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY; // 1: counted in lines
      const bottom = document.documentElement.scrollHeight - window.innerHeight;
      if (!frame) {
        position = window.scrollY;
        goal = position;
        before = performance.now();
        frame = requestAnimationFrame(glide);
      }
      goal = Math.min(Math.max(goal + notch, 0), Math.max(bottom, 0));
    }

    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('wheel', onWheel);
      cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
