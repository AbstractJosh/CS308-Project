import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { canBend, lensMap } from '../utils/lens.js';
import { prefersReducedMotion } from '../utils/motion.js';
import './GlassPane.css';

const MAX_BEZEL = 30; // px: how wide the bending rim is on a big pane
const BEND = 2.4; // how far the rim looks inwards, in bezels
// Glass bends blue light more than red: each colour gets its own strength, which leaves the
// faint colour fringe along the rim. The matrix keeps only that colour.
const COLOURS = [
  { name: 'red', strength: 1, keep: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' },
  { name: 'green', strength: 1.06, keep: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' },
  { name: 'blue', strength: 1.12, keep: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0' },
];

// A pane of liquid glass: what lies behind it is bent along the rim (utils/lens.js), and the light
// on the rim follows the pointer. The glass is a layer behind the content, so content stays sharp.
// Set --glass-tint on className to keep text readable, and wobble to let the pane lean to the pointer.
// Never put opacity, filter or a mask on a parent of a pane: the glass then can't see the page.
export default function GlassPane({ radius, className = '', wobble = false, children }) {
  const ref = useRef(null);
  const id = `lens-${useId().replace(/\W/g, '')}`;
  const [size, setSize] = useState(null);
  const [still] = useState(prefersReducedMotion);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !ref.current) return undefined;
    // The whole box with its padding: the glass covers all of it.
    const observer = new ResizeObserver(([entry]) => {
      const w = entry.target.offsetWidth;
      const h = entry.target.offsetHeight;
      setSize((old) => (old && old.w === w && old.h === h ? old : { w, h }));
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const lens = useMemo(() => {
    if (!size || !size.w || !size.h || !canBend()) return null;
    const bezel = Math.min(MAX_BEZEL, size.w / 2, size.h / 2);
    const map = lensMap(size.w, size.h, radius, bezel);
    return map && { map, bend: bezel * BEND };
  }, [size, radius]);

  function followPointer(event) {
    const pane = ref.current;
    const box = pane.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    pane.style.setProperty('--glass-x', `${x * 100}%`);
    pane.style.setProperty('--glass-y', `${y * 100}%`);
    pane.style.setProperty('--glass-light', `${Math.atan2(y - 0.5, x - 0.5) * (180 / Math.PI) - 90}deg`);
    if (wobble) {
      pane.style.setProperty('--lean-x', `${(x - 0.5) * 14}px`);
      pane.style.setProperty('--lean-y', `${(y - 0.5) * 10}px`);
    }
  }

  function settle() {
    ref.current.style.removeProperty('--lean-x');
    ref.current.style.removeProperty('--lean-y');
  }

  return (
    <div
      ref={ref}
      className={`glass-pane ${className}`.trim()}
      style={{ borderRadius: radius }}
      onPointerMove={still ? undefined : followPointer}
      onPointerLeave={still ? undefined : settle}
    >
      {lens && (
        <svg className="glass-pane-lens" aria-hidden="true" width="0" height="0">
          <filter
            id={id}
            filterUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={size.w}
            height={size.h}
            colorInterpolationFilters="sRGB"
          >
            <feImage href={lens.map} x="0" y="0" width={size.w} height={size.h} result="map" />
            {COLOURS.map(({ name, strength, keep }) => [
              <feDisplacementMap
                key={`${name}-bend`}
                in="SourceGraphic"
                in2="map"
                scale={lens.bend * strength}
                xChannelSelector="R"
                yChannelSelector="G"
              />,
              <feColorMatrix key={name} values={keep} result={name} />,
            ])}
            <feBlend in="red" in2="green" mode="screen" result="red-green" />
            <feBlend in="red-green" in2="blue" mode="screen" />
          </filter>
        </svg>
      )}
      <div
        className="glass-pane-layer"
        aria-hidden="true"
        style={lens ? { backdropFilter: `blur(var(--glass-blur, 1.5px)) url(#${id}) saturate(1.5)` } : undefined}
      />
      <div className="glass-pane-content">{children}</div>
    </div>
  );
}
