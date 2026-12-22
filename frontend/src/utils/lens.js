// The maths behind GlassPane: a displacement map for a pane of glass with a rounded, polished
// edge. The middle is flat and lets the page through unchanged; near the edge every pixel shows
// what lies further in, which is how a thick glass rim bends light.

// How far the rim bends at a given depth: 1 on the edge, 0 from the bezel inwards (a quarter circle).
export function edgePull(depth, bezel) {
  if (depth >= bezel) return 0;
  const t = 1 - Math.max(depth, 0) / bezel;
  return 1 - Math.sqrt(1 - t * t);
}

// RGBA pixels for feDisplacementMap: red is the x shift, green the y shift, 128 is no shift.
export function lensPixels(width, height, radius, bezel) {
  const r = Math.min(radius, width / 2, height / 2);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      // Signed distance to a rounded rectangle, measured from its centre.
      const px = x + 0.5 - width / 2;
      const py = y + 0.5 - height / 2;
      const qx = Math.abs(px) - (width / 2 - r);
      const qy = Math.abs(py) - (height / 2 - r);
      const corner = qx > 0 && qy > 0;
      const length = corner ? Math.hypot(qx, qy) : Math.max(qx, qy);
      const pull = edgePull(r - length, bezel);
      // The direction out of the pane; the shift points the other way, towards the middle.
      let nx = 0;
      let ny = 0;
      if (corner) {
        nx = (qx / length) * Math.sign(px);
        ny = (qy / length) * Math.sign(py);
      } else if (qx > qy) nx = Math.sign(px);
      else ny = Math.sign(py);
      const i = (y * width + x) * 4;
      pixels[i] = 128 - nx * pull * 127;
      pixels[i + 1] = 128 - ny * pull * 127;
      pixels[i + 2] = 128;
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

// The map as an image URL for feImage, or null where there is no canvas (tests). Drawing one takes
// a while, so they are kept: a page that opens again has its glass at once.
const drawn = new Map();
export function lensMap(width, height, radius, bezel) {
  const key = [width, height, radius, bezel].join();
  if (!drawn.has(key)) {
    if (drawn.size >= 40) drawn.clear(); // resizing the window makes a new size at every step
    drawn.set(key, drawLensMap(width, height, radius, bezel));
  }
  return drawn.get(key);
}

function drawLensMap(width, height, radius, bezel) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext?.('2d');
  if (!context) return null;
  context.putImageData(new ImageData(lensPixels(width, height, radius, bezel), width, height), 0, 0);
  return canvas.toDataURL();
}

// Only Chromium (Chrome, Edge, Opera) runs SVG filters on what is behind an element. Safari and
// Firefox keep the frosted glass of GlassPane.css.
export function canBend() {
  return typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent);
}
