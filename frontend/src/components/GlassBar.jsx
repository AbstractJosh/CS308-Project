import { useEffect, useId, useRef, useState } from 'react';
import './GlassBar.css';

// "Liquid glass": a frosted bar whose edges bend what is behind it, like a lens.
// Everywhere: backdrop-filter blur + saturate and a light edge.
// Chromium only (it is the only engine that accepts an SVG filter in backdrop-filter):
// we also draw a displacement map for the bar's exact size, so the content behind it
// is pushed inwards near the rounded edges and stays sharp in the middle.

const BEZEL = 18; // default: px from the edge where the glass bends
const STRENGTH = 26; // default: how far (px) the edge pulls the background

function supportsRefraction() {
  if (typeof navigator === 'undefined' || !navigator.userAgentData) return false;
  return navigator.userAgentData.brands.some((brand) => brand.brand === 'Chromium');
}

// Red = horizontal shift, green = vertical shift, 128 = no shift.
function displacementMap(width, height, radius, bezel) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const image = ctx.createImageData(width, height);
  const r = Math.min(radius, height / 2, width / 2);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      // nearest point on the straight middle part of the rounded rectangle
      const cx = Math.min(Math.max(x, r), width - r);
      const cy = Math.min(Math.max(y, r), height - r);
      const dx = x - cx;
      const dy = y - cy;
      const fromCentre = Math.hypot(dx, dy);
      const toEdge = r - fromCentre;
      let shiftX = 0;
      let shiftY = 0;
      if (toEdge < bezel && fromCentre > 0) {
        const amount = (1 - Math.max(toEdge, 0) / bezel) ** 2;
        shiftX = (-dx / fromCentre) * amount;
        shiftY = (-dy / fromCentre) * amount;
      }
      const i = (y * width + x) * 4;
      image.data[i] = 128 + shiftX * 127;
      image.data[i + 1] = 128 + shiftY * 127;
      image.data[i + 2] = 128;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export default function GlassBar({
  as: Tag = 'div',
  className = '',
  radius = 999,
  strength = STRENGTH,
  bezel = BEZEL,
  style: ownStyle,
  children,
  ...rest
}) {
  const ref = useRef(null);
  const filterId = `glass-${useId().replace(/:/g, '')}`;
  const [map, setMap] = useState(null);

  useEffect(() => {
    if (!supportsRefraction()) return undefined;
    const element = ref.current;
    let timer = 0;
    let last = { w: 0, h: 0 };
    // Drawing the map is a pixel loop, so while the element is animating its size we wait
    // until it settles instead of redrawing every frame.
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const { width, height } = element.getBoundingClientRect();
        const w = Math.round(width);
        const h = Math.round(height);
        if (w > 0 && h > 0 && (Math.abs(w - last.w) > 2 || Math.abs(h - last.h) > 2)) {
          last = { w, h };
          setMap({ url: displacementMap(w, h, radius, bezel), w, h });
        }
      }, last.w ? 120 : 0);
    });
    observer.observe(element);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [radius, bezel]);

  const style = map ? { ...ownStyle, '--glass-filter': `url(#${filterId})` } : ownStyle;

  return (
    <Tag ref={ref} className={`glass ${map ? 'glass-refract' : ''} ${className}`} style={style} {...rest}>
      {map && (
        <svg className="glass-defs" width="0" height="0" aria-hidden="true" focusable="false">
          <filter id={filterId} x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={strength} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
      {children}
    </Tag>
  );
}
