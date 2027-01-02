// Draws a portafilter as text. For every character cell we shoot a ray at a 3D shape
// described by signed distance functions (SDFs), find where it hits, light that point,
// and turn the brightness into a character: dark cells get ' ', bright cells get '@'.
// Pure functions, no DOM, so they can be unit tested. The canvas component colours them.

// From light to dense: the 12 characters of the famous spinning ASCII donut (donut.c).
// A short ramp of clearly different shapes reads better than a long noisy one.
export const RAMP = ' .,-~:;=!*#$@';

// What a cell shows: nothing, polished steel, the black handle grip or the filter screen.
export const MATERIAL = { NONE: 0, STEEL: 1, HANDLE: 2, SCREEN: 3 };

const length2 = (x, y) => Math.sqrt(x * x + y * y);
const length3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Cylinder standing on the y axis with rounded edges: radius r, half height h, rounding e.
function cylinder(x, y, z, r, h, e = 0) {
  const dx = length2(x, z) - r + e;
  const dy = Math.abs(y) - h + e;
  return Math.min(Math.max(dx, dy), 0) + length2(Math.max(dx, 0), Math.max(dy, 0)) - e;
}

// Ring lying flat: big radius R, tube radius r.
function torus(x, y, z, R, r) {
  return length2(length2(x, z) - R, y) - r;
}

// Squashed sphere with radii rx, ry, rz (a close enough distance for ray marching).
function ellipsoid(x, y, z, rx, ry, rz) {
  return (length3(x / rx, y / ry, z / rz) - 1) * Math.min(rx, ry, rz);
}

// Rounded stick from a to b whose radius goes from ra to rb.
function cone(x, y, z, a, b, ra, rb) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const pax = x - a[0], pay = y - a[1], paz = z - a[2];
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  return length3(pax - bax * h, pay - bay * h, paz - baz * h) - (ra + (rb - ra) * h);
}

function box(x, y, z, bx, by, bz) {
  const qx = Math.abs(x) - bx, qy = Math.abs(y) - by, qz = Math.abs(z) - bz;
  return length3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
}

// Joins two shapes with a fillet of size k instead of a sharp crease.
function smoothUnion(a, b, k) {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
}

// Measurements follow the reference model: basket 1.2 across, handle about 1.4 basket
// diameters long, grip a bit thicker towards the hand, chamfered steel end cap.
const GRIP_START = [0, 0.02, 0.92];
const GRIP_END = [0, 0.08, 1.78];
export const HANDLE_TIP = [0, 0.1, 2.3];

// The portafilter in its own space: basket centred on the origin, opening up (+y),
// handle along +z. Returns the distance to the nearest surface; out.material says which part.
export function portafilter(x, y, z, out) {
  // basket body: straight wall under the rim, then a rounded bottom
  const wall = cylinder(x, y - 0.02, z, 0.6, 0.11, 0.02);
  const bottom = Math.max(ellipsoid(x, y + 0.08, z, 0.6, 0.26, 0.6), y + 0.08);
  let body = smoothUnion(wall, bottom, 0.05);
  // a fine groove around the outside, just under the rim
  body = Math.max(body, -torus(x, y - 0.05, z, 0.605, 0.012));
  // the basket inside, hollowed out, with a rolled lip on top
  const inside = cylinder(x, y - 0.14, z, 0.5, 0.15);
  const insideBowl = ellipsoid(x, y + 0.0, z, 0.5, 0.14, 0.5);
  body = Math.max(body, -Math.min(inside, insideBowl));
  body = Math.min(body, torus(x, y - 0.13, z, 0.56, 0.045));
  // two lugs on the rim that lock into the machine
  body = Math.min(body, box(Math.abs(x) - 0.64, y - 0.08, z, 0.07, 0.028, 0.13) - 0.01);

  // underneath: a post and two spouts curving out and down, like a little claw
  let spout = cylinder(x, y + 0.36, z, 0.09, 0.08, 0.02);
  const sx = Math.abs(x);
  spout = smoothUnion(spout, cone(sx, y, z, [0.02, -0.42, 0], [0.16, -0.5, 0], 0.055, 0.045), 0.04);
  spout = smoothUnion(spout, cone(sx, y, z, [0.16, -0.5, 0], [0.2, -0.62, 0], 0.045, 0.04), 0.03);
  body = smoothUnion(body, spout, 0.06);

  // neck, collar and the steel ring before the grip
  let steel = smoothUnion(body, cone(x, y, z, [0, 0.0, 0.5], [0, 0.01, 0.8], 0.07, 0.065), 0.05);
  steel = Math.min(steel, cone(x, y, z, [0, 0.01, 0.78], [0, 0.015, 0.9], 0.105, 0.11));
  steel = Math.min(steel, cone(x, y, z, [0, 0.08, 1.8], [0, 0.085, 1.86], 0.135, 0.135));
  // end cap: widens a little, then a chamfered end
  steel = Math.min(steel, cone(x, y, z, [0, 0.085, 1.88], [0, 0.095, 2.2], 0.14, 0.155));
  steel = Math.min(steel, cone(x, y, z, [0, 0.095, 2.2], HANDLE_TIP, 0.155, 0.12));

  // black grip, slightly fuller towards the hand
  const grip = cone(x, y, z, GRIP_START, GRIP_END, 0.095, 0.125);

  // perforated filter screen at the bottom of the basket
  const screen = cylinder(x, y + 0.115, z, 0.34, 0.012);

  const d = Math.min(steel, grip, screen);
  if (out) {
    out.material = d === screen ? MATERIAL.SCREEN : d === grip ? MATERIAL.HANDLE : MATERIAL.STEEL;
    out.x = x;
    out.z = z;
  }
  return d;
}

const CAMERA_Z = -6;
const BOUND = 3.0; // every pose fits in this sphere around the pivot (the far basket edge is 2.9 away)
const MIDDLE = [0, 0, 0.85]; // halfway along the portafilter
const DEFAULTS = { tilt: Math.PI / 4, cellAspect: 0.6, zoom: 0.3, mode: 'merged', roll: -0.5 };

const mul = (a, b) => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
const rotX = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
const rotY = (t) => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];
const rotZ = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
// stands it up: object x -> x, object z (handle) -> up, object y (basket opening) -> towards us
const STAND_UP = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];

// The pose, as one rotation matrix M plus a point of the portafilter (objPivot) that is
// pinned to a point on screen (camPivot). Both directions are then cheap:
//   camera = M * (object - objPivot) + camPivot      object = M^T * (camera - camPivot) + objPivot
// tilt: how far the handle leans away from pointing straight up.
//   tip:       the end of the handle is pinned near the top; everything turns around a
//              vertical line through it, so the basket swings round in a circle
//   turntable: like a product on a turntable; turns around a vertical line through its middle
//   axis:      leans to the side and spins around its own handle, staying in place
//   merged:    turntable and axis together
function view(angle, tilt, mode = DEFAULTS.mode, roll = DEFAULTS.roll) {
  if (mode === 'tip') {
    return { m: mul(rotY(angle), mul(rotX(tilt), STAND_UP)), objPivot: HANDLE_TIP, camPivot: [0, 1.25, 0] };
  }
  if (mode === 'merged') {
    // B and C together: turns on the turntable while rolling around its own handle
    // roll: how fast it rolls compared with the turn (0.5 = half as fast, calmer);
    // negative rolls the opposite way to the turn
    const m = mul(rotY(angle), mul(rotZ(-tilt), mul(rotX(-0.3), mul(STAND_UP, rotZ(angle * roll)))));
    return { m, objPivot: MIDDLE, camPivot: [0, 0, 0] };
  }
  if (mode === 'axis') {
    return { m: mul(rotZ(-tilt), mul(rotX(-0.35), mul(STAND_UP, rotZ(angle)))), objPivot: MIDDLE, camPivot: [0, 0, 0] };
  }
  return { m: mul(rotY(angle), mul(rotX(tilt), STAND_UP)), objPivot: MIDDLE, camPivot: [0, -0.1, 0] };
}

// camera space -> portafilter space
function toObject(x, y, z, v) {
  const { m, objPivot: o, camPivot: c } = v;
  const px = x - c[0], py = y - c[1], pz = z - c[2];
  return [
    m[0][0] * px + m[1][0] * py + m[2][0] * pz + o[0],
    m[0][1] * px + m[1][1] * py + m[2][1] * pz + o[1],
    m[0][2] * px + m[1][2] * py + m[2][2] * pz + o[2],
  ];
}

// portafilter space -> camera space (the reverse of toObject)
function toCamera(x, y, z, v) {
  const { m, objPivot: o, camPivot: c } = v;
  const ox = x - o[0], oy = y - o[1], oz = z - o[2];
  return [
    m[0][0] * ox + m[0][1] * oy + m[0][2] * oz + c[0],
    m[1][0] * ox + m[1][1] * oy + m[1][2] * oz + c[1],
    m[2][0] * ox + m[2][1] * oy + m[2][2] * oz + c[2],
  ];
}

// Where on the character grid a point of the portafilter appears (used for the drips).
export function projectToGrid(point, cols, rows, angle, options = {}) {
  const { tilt, cellAspect, zoom, mode, roll } = { ...DEFAULTS, ...options };
  const [x, y, z] = toCamera(point[0], point[1], point[2], view(angle, tilt, mode, roll));
  const depth = z - CAMERA_Z;
  const spanX = (cols * cellAspect) / rows;
  return {
    col: ((x / depth / zoom) / (2 * spanX) + 0.5) * cols,
    row: (0.5 - (y / depth / zoom) / 2) * rows,
  };
}

export const SPOUT_TIPS = [
  [0.2, -0.66, 0],
  [-0.2, -0.66, 0],
];

// Lights the portafilter on a cols x rows grid. Returns brightness (0..1) and material per cell.
export function renderGrid(cols, rows, angle, options = {}) {
  const { tilt, cellAspect, zoom, mode, roll } = { ...DEFAULTS, ...options };
  const v = view(angle, tilt, mode, roll);
  const brightness = new Float32Array(cols * rows);
  const material = new Uint8Array(cols * rows);
  const hit = { material: 0 };
  const spanX = (cols * cellAspect) / rows;
  const e = 0.0015;
  // key light from the upper left in front, so the steel gets a highlight we can see
  const lx = -0.48, ly = 0.66, lz = -0.58;
  const sdf = (x, y, z, out) => {
    const [ox, oy, oz] = toObject(x, y, z, v);
    return portafilter(ox, oy, oz, out);
  };

  for (let row = 0; row < rows; row += 1) {
    const w = -((row + 0.5) / rows - 0.5) * 2;
    for (let col = 0; col < cols; col += 1) {
      const u = ((col + 0.5) / cols - 0.5) * 2 * spanX;
      let dx = u * zoom, dy = w * zoom, dz = 1;
      const dl = length3(dx, dy, dz);
      dx /= dl; dy /= dl; dz /= dl;

      // skip rays that miss the bounding sphere: most of the grid is empty
      const ocx = -v.camPivot[0], ocy = -v.camPivot[1], ocz = CAMERA_Z - v.camPivot[2];
      const b = dx * ocx + dy * ocy + dz * ocz;
      const disc = b * b - (ocx * ocx + ocy * ocy + ocz * ocz - BOUND * BOUND);
      if (disc < 0) continue;
      let t = -b - Math.sqrt(disc);
      const tEnd = -b + Math.sqrt(disc);

      let found = false;
      for (let step = 0; step < 96 && t < tEnd; step += 1) {
        const d = sdf(dx * t, dy * t, CAMERA_Z + dz * t, null);
        if (d < 0.002) { found = true; break; }
        t += d * 0.9;
      }
      if (!found) continue;

      const px = dx * t, py = dy * t, pz = CAMERA_Z + dz * t;
      sdf(px, py, pz, hit);
      let nx = sdf(px + e, py, pz) - sdf(px - e, py, pz);
      let ny = sdf(px, py + e, pz) - sdf(px, py - e, pz);
      let nz = sdf(px, py, pz + e) - sdf(px, py, pz - e);
      const nl = length3(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;

      const lightLen = length3(lx, ly, lz);
      const diffuse = Math.max(0, (nx * lx + ny * ly + nz * lz) / lightLen);
      // half vector between the light and the eye (the eye looks back along the ray)
      let hx = lx / lightLen - dx, hy = ly / lightLen - dy, hz = lz / lightLen - dz;
      const hl = length3(hx, hy, hz);
      hx /= hl; hy /= hl; hz /= hl;
      const specular = Math.max(0, nx * hx + ny * hy + nz * hz) ** (hit.material === MATERIAL.HANDLE ? 30 : 60);
      const rim = (1 - Math.abs(nx * dx + ny * dy + nz * dz)) ** 3;
      // chrome mostly shows its surroundings: reflect the view ray and look up a simple
      // studio (bright ceiling, dark floor, a few soft light strips). That banding is what
      // makes polished steel read as steel.
      const dn = dx * nx + dy * ny + dz * nz;
      const ry = dy - 2 * dn * ny;
      const rx = dx - 2 * dn * nx;
      const studio = clamp(0.5 + 0.5 * ry, 0, 1) ** 1.6 * 0.75 + 0.25 * (0.5 + 0.5 * Math.sin(rx * 7 + ry * 3));

      let level;
      if (hit.material === MATERIAL.HANDLE) {
        level = 0.04 + 0.18 * diffuse + 0.85 * specular + 0.2 * rim * studio;
      } else if (hit.material === MATERIAL.SCREEN) {
        // the screen is perforated: a grid of tiny holes
        const holes = Math.sin(hit.x * 90) * Math.sin(hit.z * 90) > 0.2 ? 0.45 : 1;
        level = (0.15 + 0.45 * diffuse + 0.3 * studio) * holes;
      } else {
        level = 0.08 + 0.3 * diffuse + 0.55 * studio + 0.9 * specular + 0.12 * rim;
      }

      const i = row * cols + col;
      material[i] = hit.material;
      brightness[i] = clamp(level, 0, 1);
    }
  }
  return { brightness, material, cols, rows };
}

export function charFor(level) {
  return RAMP[Math.max(1, Math.round(clamp(level, 0, 1) * (RAMP.length - 1)))];
}

// Plain text version: rows of characters. Handy for tests and for a quick look in a terminal.
// invert: for a light page, where more ink looks darker, so shadows get the dense characters.
export function renderPortafilter(cols, rows, angle, options = {}) {
  const { brightness, material } = renderGrid(cols, rows, angle, options);
  const lines = [];
  for (let row = 0; row < rows; row += 1) {
    let line = '';
    for (let col = 0; col < cols; col += 1) {
      const i = row * cols + col;
      line += material[i] ? charFor(options.invert ? 1 - brightness[i] : brightness[i]) : ' ';
    }
    lines.push(line);
  }
  return lines.join('\n');
}
