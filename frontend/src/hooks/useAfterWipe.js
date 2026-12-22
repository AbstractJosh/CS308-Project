import { startTransition, useEffect, useState } from 'react';

// False while a page is being uncovered by the liquid wipe (LiquidWipe.jsx), true from its end on,
// and true from the start when the page was opened any other way. Lets a long page draw only what
// the wipe shows and add the rest afterwards.
export function useAfterWipe() {
  const [over, setOver] = useState(() => document.documentElement.dataset.wiped !== 'running');
  useEffect(() => {
    if (over) return undefined;
    const finish = () => startTransition(() => setOver(true));
    if (document.documentElement.dataset.wiped !== 'running') finish(); // it ended before we listened
    document.addEventListener('wipe-over', finish);
    return () => document.removeEventListener('wipe-over', finish);
  }, [over]);
  return over;
}
