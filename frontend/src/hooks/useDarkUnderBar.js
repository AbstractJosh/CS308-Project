import { useLayoutEffect } from 'react';

// The top bar is clear glass, so its words must be light over a dark section and dark over the
// normal light page. A dark section calls this hook with its ref; while that section is under
// the bar, <html> has data-bar="dark" and Header.css switches the colours.
const BAR_MIDDLE = 44; // px from the top: --bar-top + half of --bar-height (Header.css)

const underBar = new Set(); // sections under the bar right now (two can meet at an edge)

function update(element, isUnder) {
  if (isUnder) underBar.add(element);
  else underBar.delete(element);
  if (underBar.size > 0) document.documentElement.dataset.bar = 'dark';
  else delete document.documentElement.dataset.bar;
}

export function useDarkUnderBar(ref) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;

    function check() {
      const { top, bottom } = element.getBoundingClientRect();
      update(element, top <= BAR_MIDDLE && bottom > BAR_MIDDLE);
    }

    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      update(element, false);
    };
  }, [ref]);
}
