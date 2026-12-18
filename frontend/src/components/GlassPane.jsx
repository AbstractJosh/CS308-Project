import { useLayoutEffect, useRef, useState } from 'react';
import LiquidGlass from 'liquid-glass-react';
import './GlassPane.css';

// The one place that uses liquid-glass-react. The library hides overflow, centres itself on
// top/left and styles with Tailwind classes this app doesn't have, so it never wraps content:
// it draws the glass as a layer behind it, sized to this box. Set --glass-tint on className
// to make text readable over busy photos.
export default function GlassPane({ radius, className = '', wobble = false, children }) {
  const ref = useRef(null);
  const [size, setSize] = useState(null);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      setSize((old) => (old && old.w === w && old.h === h ? old : { w, h }));
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={`glass-pane ${className}`.trim()} style={{ borderRadius: radius }}>
      {size && size.w > 0 && (
        <div className="glass-pane-layer" aria-hidden="true">
          {/* key: the library measures itself only on mount, so a new size remounts it */}
          <LiquidGlass
            key={`${size.w}x${size.h}`}
            cornerRadius={radius}
            padding="0"
            elasticity={wobble ? 0.15 : 0}
            mouseContainer={ref}
            style={{ position: 'absolute', top: '50%', left: '50%' }}
          >
            <div style={{ width: size.w, height: size.h }} />
          </LiquidGlass>
        </div>
      )}
      <div className="glass-pane-content">{children}</div>
    </div>
  );
}
