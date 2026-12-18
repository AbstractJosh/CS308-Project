import { useEffect, useRef } from 'react';
import { MATERIAL, RAMP, renderGrid } from '../utils/asciiPortafilter.js';
import './AsciiPortafilter.css';

// A portafilter drawn in characters on a canvas. It turns slowly like a product on a
// turntable while rolling around its own handle, so every side comes past: the basket
// with its screen, the lugs, the spouts underneath. Drag it to spin it faster; it settles
// back to its own pace. Reduced motion: one still frame.

const FRAME_MS = 50; // 20 frames a second is smooth enough for text and keeps the CPU calm
const TURN_SPEED = (2 * Math.PI) / 16; // one full turn every 16 seconds
const MAX_COLS = 120;
const FONT = '600 {size}px ui-monospace, "SF Mono", Menlo, Consolas, monospace';

// Ink colour per material, from the lit side (light) to the shadow side (dark).
// Brushed steel with a warm undertone, the same range as the 404's gradient,
// so the drawing and the number look like they're made of the same metal.
const INK = {
  [MATERIAL.STEEL]: [
    [176, 180, 185],
    [64, 58, 54],
  ],
  [MATERIAL.HANDLE]: [
    [120, 108, 100],
    [38, 30, 26],
  ],
  [MATERIAL.SCREEN]: [
    [168, 156, 140],
    [96, 84, 72],
  ],
};

// How far the camera zooms out (bigger = smaller drawing) so the whole portafilter fits
// the box in every pose, whatever the box's shape. It reaches about 1.6 units from its
// middle; the camera is 6 units away. The extra 15% covers perspective and a margin.
function fitZoom(cols, rows, cellAspect) {
  const reach = (1.6 / 6) * 1.15;
  const widthToHeight = (cols * cellAspect) / rows;
  return Math.max(reach, reach / widthToHeight);
}

function inkFor(material, brightness) {
  const [light, dark] = INK[material];
  const r = Math.round(dark[0] + (light[0] - dark[0]) * brightness);
  const g = Math.round(dark[1] + (light[1] - dark[1]) * brightness);
  const b = Math.round(dark[2] + (light[2] - dark[2]) * brightness);
  return `rgb(${r},${g},${b})`;
}

// On a light page, more ink looks darker, so shadows get the dense characters
// and highlights get the thin ones.
function glyphFor(brightness) {
  const level = 1 - brightness;
  return RAMP[Math.max(1, Math.round(level * (RAMP.length - 1)))];
}

// turn: -1 counter-clockwise, 1 clockwise. roll: how fast it rolls around its handle
// compared with the turn; negative rolls the other way.
export default function AsciiPortafilter({ className = '', tiltDegrees = 60, turn = 1, roll = 0.5, label }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tilt = (tiltDegrees * Math.PI) / 180;
    const IDLE_SPEED = turn * TURN_SPEED;
    const grid = { cols: 0, rows: 0, cell: 0, line: 0, font: '' };
    const spin = { angle: 0.6, velocity: IDLE_SPEED };
    const drag = { active: false, x: 0, lastTime: 0 };
    let lastFrame = 0;
    let frame = 0;
    let visible = true;

    function layout() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // pick the font size from the width, then measure what a character really is,
      // so the portafilter keeps its true proportions on every machine
      const size = Math.max(6, Math.min(11, width / (MAX_COLS * 0.6)));
      grid.font = FONT.replace('{size}', size.toFixed(2));
      ctx.font = grid.font;
      grid.cell = ctx.measureText('M').width || size * 0.6;
      grid.line = size * 1.08;
      grid.cols = Math.max(20, Math.floor(width / grid.cell));
      grid.rows = Math.max(10, Math.floor(height / grid.line));
      ctx.textBaseline = 'top';
    }

    function draw() {
      const { cols, rows, cell, line } = grid;
      const { brightness, material } = renderGrid(cols, rows, spin.angle, {
        tilt,
        roll,
        cellAspect: cell / line,
        zoom: fitZoom(cols, rows, cell / line),
      });
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = grid.font;
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const i = row * cols + col;
          if (!material[i]) continue;
          ctx.fillStyle = inkFor(material[i], brightness[i]);
          ctx.fillText(glyphFor(brightness[i]), col * cell, row * line);
        }
      }
    }

    function tick(now) {
      if (visible && now - lastFrame >= FRAME_MS) {
        const dt = Math.min(0.1, (now - lastFrame) / 1000);
        lastFrame = now;
        if (!drag.active) {
          // after a fling, ease back to the idle pace
          spin.velocity += (IDLE_SPEED - spin.velocity) * Math.min(1, dt * 1.2);
          spin.angle += spin.velocity * dt;
        }
        draw();
      }
      frame = requestAnimationFrame(tick);
    }

    function onDown(event) {
      drag.active = true;
      drag.x = event.clientX;
      drag.lastTime = performance.now();
      canvas.setPointerCapture?.(event.pointerId);
      canvas.classList.add('is-dragging');
    }

    function onMove(event) {
      if (!drag.active) return;
      const now = performance.now();
      const dt = Math.max(0.008, (now - drag.lastTime) / 1000);
      const turn = (event.clientX - drag.x) * 0.01;
      spin.angle += turn;
      spin.velocity = turn / dt;
      drag.x = event.clientX;
      drag.lastTime = now;
    }

    function onUp() {
      drag.active = false;
      spin.velocity = Math.max(-6, Math.min(6, spin.velocity));
      canvas.classList.remove('is-dragging');
    }

    layout();
    draw();
    const resizeObserver = new ResizeObserver(() => {
      layout();
      draw();
    });
    resizeObserver.observe(canvas);

    if (reduceMotion) {
      return () => resizeObserver.disconnect();
    }

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    intersection.observe(canvas);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    frame = requestAnimationFrame((now) => {
      lastFrame = now;
      tick(now);
    });

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    };
  }, [tiltDegrees, turn, roll]);

  return (
    <canvas
      ref={canvasRef}
      className={`ascii-portafilter ${className}`}
      role="img"
      aria-label={label || 'A portafilter drawn in text characters, turning slowly. Drag it to spin it.'}
    />
  );
}
