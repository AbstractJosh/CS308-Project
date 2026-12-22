// The outline of a growing drop of liquid, for LiquidWipe.
const POINTS = 96;
const STEPS = 45;

// The drop's edge around (x, y): a circle whose rim swells and sags. phase makes the waves travel.
export function dropOutline(x, y, radius, wave, phase) {
  return Array.from({ length: POINTS }, (_, i) => {
    const a = (i / POINTS) * Math.PI * 2;
    const swell =
      0.55 * Math.sin(2 * a + phase) + 0.3 * Math.sin(3 * a - phase * 1.4) + 0.15 * Math.sin(5 * a + phase * 2);
    const r = Math.max(0, radius + wave * swell);
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  });
}

const css = (points) => points.map(([px, py]) => `${px.toFixed(1)}px ${py.toFixed(1)}px`).join(',');

// Clip-path keyframes for a drop that grows from (x, y) until it covers the window: page is the new
// page inside the drop, hole is the old page around it. The gap between them is the drop's rim.
export function wipeKeyframes(x, y, width, height) {
  const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  const maxWave = Math.min(110, reach * 0.12);
  const page = [];
  const hole = [];
  for (let step = 0; step <= STEPS; step += 1) {
    const t = step / STEPS;
    const grown = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t); // ease in and out
    const radius = grown * (reach + maxWave) * 1.02;
    const wave = Math.min(radius * 0.22, maxWave);
    const phase = t * 5;
    const rim = Math.min(radius * 0.12, 22);
    const outer = dropOutline(x, y, radius + rim, wave, phase - 0.12); // a little behind: an uneven rim
    const frame = [[0, 0], [width, 0], [width, height], [0, height], [0, 0]];
    page.push(`polygon(${css(dropOutline(x, y, radius, wave, phase))})`);
    hole.push(`polygon(evenodd,${css([...frame, ...outer, outer[0], [0, 0]])})`);
  }
  return { page, hole };
}
