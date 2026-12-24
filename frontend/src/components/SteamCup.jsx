import { useEffect, useRef, useState } from 'react';
import './SteamCup.css';

// Hero scene in one WebGL fragment shader (no libraries):
// a porcelain cup of coffee in soft window light, with steam made of liquid glass.
// The steam is a set of metaballs: blobs whose fields add up, so they merge and split
// as they rise. Inside the steam we bend (refract) the window light behind it, add a
// bright rim and a highlight, and split the colours a little at the edges, like real glass.
// The pointer pushes the steam away; a click sends up an extra puff.
// Reduced motion: one still frame. No WebGL: a static picture made with CSS.

const BLOBS = 5;

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uBlobs[${BLOBS}]; // xy: centre, z: radius (scene units)

const vec3 PORCELAIN = vec3(0.965, 0.957, 0.945);
const vec3 SUN = vec3(1.0, 0.86, 0.66);

// ---- the room behind the steam: porcelain wall with window light falling across it ----
float band(float x, float a, float b, float soft) {
  return smoothstep(a - soft, a + soft, x) * (1.0 - smoothstep(b - soft, b + soft, x));
}

vec3 wall(vec2 p, vec2 uv) {
  // light comes through a window with four panes, slanted, drifting very slowly
  vec2 q = vec2(p.x * 0.94 + p.y * 0.34, p.y * 0.94 - p.x * 0.34);
  q.x += 0.03 * sin(uTime * 0.11);
  float panes = band(q.x, -0.62, -0.08, 0.035) + band(q.x, 0.02, 0.56, 0.035);
  panes *= band(q.y, -0.25, 0.42, 0.04) + band(q.y, 0.5, 1.15, 0.04);
  // a leaf shadow moving in the breeze, so the glass has shapes to bend
  vec2 l = p - vec2(0.42 + 0.03 * sin(uTime * 0.4), 0.78 + 0.02 * cos(uTime * 0.33));
  float leaf = smoothstep(0.02, 0.0, length(l * vec2(1.0, 2.6)) - 0.12);
  float twig = smoothstep(0.012, 0.0, abs(l.y + 0.14 * l.x) - 0.006) * step(0.0, l.x) * step(l.x, 0.45);
  float light = panes * (1.0 - 0.8 * max(leaf, twig));
  vec3 color = PORCELAIN;
  color = mix(color, mix(PORCELAIN, SUN, 0.5), light * 0.85);
  color *= 1.0 - 0.035 * smoothstep(0.2, -0.9, p.y); // the table side of the room is a bit darker
  // fade to the plain page colour at the edges, so the canvas has no visible box
  vec2 toEdge = min(uv, 1.0 - uv);
  float edge = smoothstep(0.0, 0.22, min(toEdge.x, toEdge.y));
  return mix(PORCELAIN, color, edge);
}

// ---- the cup, seen from the side ----
float ellipse(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }

// returns colour in rgb and coverage in a
vec4 cup(vec2 p, float px) {
  vec2 c = p - vec2(0.0, -0.62);
  // saucer
  float saucer = ellipse(c - vec2(0.0, -0.33), vec2(0.62, 0.075));
  // bowl: the lower half of an ellipse, slightly flattened
  float bowl = max(ellipse(c, vec2(0.42, 0.36)), c.y);
  // handle: a ring on the right
  float handle = abs(length((c - vec2(0.43, -0.1)) * vec2(1.0, 1.25)) - 0.12) - 0.032;
  // coffee surface: a flat ellipse at the rim
  float top = ellipse(c, vec2(0.42, 0.075));
  float liquid = ellipse(c - vec2(0.0, -0.006), vec2(0.385, 0.062));

  // start from a soft porcelain shade, so anti-aliased edges don't turn into dark outlines
  vec4 outCol = vec4(0.86, 0.84, 0.81, 0.0);
  // contact shadow on the table
  float shadow = smoothstep(0.03, -0.03, ellipse(c - vec2(0.08, -0.36), vec2(0.66, 0.07)));
  outCol = mix(outCol, vec4(0.42, 0.33, 0.25, 1.0), shadow * 0.14);

  vec3 glaze = PORCELAIN * (0.84 + 0.16 * smoothstep(0.42, -0.25, c.x));   // lit from the left
  float s = smoothstep(px, -px, saucer);
  outCol = mix(outCol, vec4(glaze * (0.93 + 0.07 * smoothstep(-0.4, -0.3, c.y)), 1.0), s);
  float hd = smoothstep(px, -px, handle);
  vec3 handleCol = PORCELAIN * (0.8 + 0.14 * smoothstep(-0.25, 0.05, c.y));
  outCol = mix(outCol, vec4(handleCol, 1.0), hd);
  float b = smoothstep(px, -px, bowl);
  vec3 body = glaze * (0.9 + 0.1 * smoothstep(-0.36, 0.0, c.y));
  body += 0.08 * smoothstep(0.05, 0.0, abs(c.x + 0.25)) * smoothstep(-0.3, -0.05, c.y);   // glaze highlight
  outCol = mix(outCol, vec4(body, 1.0), b);
  float t = smoothstep(px, -px, top);
  outCol = mix(outCol, vec4(glaze, 1.0), t);
  // crema with a little latte-art heart
  float lq = smoothstep(px, -px, liquid);
  vec3 crema = mix(vec3(0.56, 0.33, 0.15), vec3(0.78, 0.53, 0.29), smoothstep(0.38, 0.0, length(c * vec2(1.0, 5.0))));
  vec2 h = (c - vec2(0.0, -0.004)) * vec2(1.0, 4.6);
  float heart = length(vec2(abs(h.x) * 1.1, h.y - abs(h.x) * 0.75)) - 0.1;
  crema = mix(crema, vec3(0.95, 0.9, 0.82), smoothstep(px * 4.0, 0.0, heart) * 0.9);
  outCol = mix(outCol, vec4(crema, 1.0), lq);
  return outCol;
}

// ---- steam: metaballs ----
// Each puff is a circle; a smooth minimum joins nearby circles with soft necks, so they
// merge and split as they move. Result is a signed distance: < 0 inside the steam.
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float steam(vec2 p) {
  // a small puff that always sits on the coffee, so the steam grows out of the cup
  float d = length((p - vec2(0.0, -0.5)) * vec2(0.8, 1.0)) - 0.075;
  for (int i = 0; i < ${BLOBS}; i++) {
    vec3 b = uBlobs[i];
    if (b.z <= 0.001) continue;
    d = smin(d, length(p - b.xy) - b.z, 0.16);
  }
  return d;
}

vec3 scene(vec2 p, float px) {
  vec4 c = cup(p, px);
  vec2 uv = (p * 0.5 / (1.0 / min(uRes.x, uRes.y))) / uRes + 0.5;
  return mix(wall(p, uv), c.rgb, c.a);
}

void main() {
  float scale = 1.0 / min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) * 2.0 * scale;
  float px = 2.0 * scale * 1.5;

  float d = steam(p);
  float inside = smoothstep(px, -px, d);
  vec3 color = scene(p, px);

  // steam only rises above the coffee: hide it where the cup is in front
  float behindCup = cup(p, px).a;

  if (inside > 0.001) {
    // the distance gradient points outwards; how deep inside we are gives the "thickness"
    float e = 0.004;
    vec2 n2 = normalize(vec2(steam(p + vec2(e, 0.0)) - steam(p - vec2(e, 0.0)),
                             steam(p + vec2(0.0, e)) - steam(p - vec2(0.0, e))) + 1e-5);
    float thick = smoothstep(0.0, 0.12, -d);        // 0 at the edge, 1 deep inside
    float slope = 1.0 - thick;                       // edges bend light the most
    vec3 n = normalize(vec3(n2 * slope * 1.4, 0.45 + thick));

    // refraction with a little colour split (red bends less than blue)
    vec2 bend = n.xy * 0.12 * slope + n2 * 0.02;
    vec3 refr;
    refr.r = scene(p - bend * 0.88, px).r;
    refr.g = scene(p - bend, px).g;
    refr.b = scene(p - bend * 1.14, px).b;
    // frosted glass: milky in the thick middle, clear and bending at the edges
    vec3 glass = mix(refr, vec3(1.0), 0.62 * thick + 0.12);

    vec3 lightDir = normalize(vec3(-0.5, 0.7, 0.6));
    float spec = pow(max(dot(reflect(-lightDir, n), vec3(0.0, 0.0, 1.0)), 0.0), 30.0);
    glass += spec * 0.6 + pow(slope, 5.0) * 0.25;
    // the edge facing away from the light sits in a little shade, which gives the puff volume
    glass *= 1.0 - 0.09 * pow(slope, 2.0) * smoothstep(0.0, 0.8, dot(n2, normalize(vec2(0.5, -0.7))));

    color = mix(color, glass, inside * (1.0 - behindCup));
  }

  gl_FragColor = vec4(color, 1.0);
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

// One puff of steam: starts small at the coffee, grows as it rises, sways, then shrinks away.
export function makeBlob(seed, startTime) {
  return {
    born: startTime,
    life: 7.5 + (seed % 7) * 0.3,
    sway: 0.6 + (seed % 5) * 0.2,
    phase: seed * 1.7,
    size: 0.16 + (seed % 4) * 0.03,
    x: (((seed * 37) % 11) / 11 - 0.5) * 0.24,
    push: { x: 0, y: 0 },
  };
}

// Where a blob is at time t: rising, swaying sideways more as it goes up.
export function blobAt(blob, t) {
  const age = (t - blob.born) / blob.life; // 0..1
  if (age < 0 || age > 1) return null;
  const rise = age;
  const y = -0.56 + rise * 1.5;
  const x = blob.x + Math.sin(t * 0.5 * blob.sway + blob.phase) * 0.34 * rise + rise * 0.05;
  const grow = Math.sin(Math.PI * Math.min(1, age * 1.15)) ** 0.8;
  return { x: x + blob.push.x, y: y + blob.push.y, r: blob.size * (0.45 + 0.9 * grow) };
}

export default function SteamCup({ className = '' }) {
  const canvasRef = useRef(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext('webgl', { antialias: false });
    if (!gl) {
      setFallback(true);
      return undefined;
    }

    let program;
    try {
      program = gl.createProgram();
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    } catch {
      setFallback(true);
      return undefined;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(program, 'uRes');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uBlobs = gl.getUniformLocation(program, 'uBlobs');

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const pointer = { x: 9, y: 9 };
    const data = new Float32Array(BLOBS * 3);
    let seed = 1;
    // stagger the first puffs so the steam is already flowing when the page opens
    const blobs = Array.from({ length: BLOBS }, (_, i) => {
      const blob = makeBlob(seed++, 0);
      blob.born = -i * (blob.life / BLOBS);
      return blob;
    });
    let frame = 0;
    let visible = true;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function toScene(event) {
      const box = canvas.getBoundingClientRect();
      const unit = Math.min(box.width, box.height) / 2;
      return {
        x: (event.clientX - box.left - box.width / 2) / unit,
        y: -(event.clientY - box.top - box.height / 2) / unit,
      };
    }

    function draw(t) {
      blobs.forEach((blob, i) => {
        let at = blobAt(blob, t);
        if (!at) {
          // this puff has faded: start a new one at the coffee
          blobs[i] = makeBlob(seed++, t);
          at = blobAt(blobs[i], t) || { x: 0, y: -0.6, r: 0 };
        }
        // the pointer pushes steam away, softly, and the push relaxes again
        const b = blobs[i];
        const dx = at.x - pointer.x;
        const dy = at.y - pointer.y;
        const dist = Math.hypot(dx, dy) || 1;
        const force = Math.max(0, 0.35 - dist) * 0.06;
        b.push.x = b.push.x * 0.97 + (dx / dist) * force;
        b.push.y = b.push.y * 0.97 + (dy / dist) * force * 0.5;
        data[i * 3] = at.x;
        data[i * 3 + 1] = at.y;
        data[i * 3 + 2] = at.r;
      });
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform3fv(uBlobs, data);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function loop(now) {
      if (visible) draw((now - start) / 1000);
      frame = requestAnimationFrame(loop);
    }

    function onMove(event) {
      const point = toScene(event);
      pointer.x = point.x;
      pointer.y = point.y;
    }

    function onLeave() {
      pointer.x = 9;
      pointer.y = 9;
    }

    function onClick() {
      // an extra puff: restart the blob that is closest to fading
      const t = (performance.now() - start) / 1000;
      let oldest = 0;
      blobs.forEach((blob, i) => {
        if (t - blob.born > t - blobs[oldest].born) oldest = i;
      });
      blobs[oldest] = makeBlob(seed++, t);
      blobs[oldest].size *= 1.35;
    }

    resize();
    draw(reduceMotion ? 3.2 : 0);
    const resizeObserver = new ResizeObserver(() => {
      resize();
      draw(reduceMotion ? 3.2 : (performance.now() - start) / 1000);
    });
    resizeObserver.observe(canvas);

    if (reduceMotion) {
      return () => resizeObserver.disconnect();
    }

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    intersection.observe(canvas);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('click', onClick);
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('click', onClick);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, []);

  return (
    <div className={`steam-cup ${className}`}>
      {fallback ? (
        <div className="steam-cup-fallback" role="img" aria-label="A cup of coffee with steam rising from it" />
      ) : (
        <canvas
          ref={canvasRef}
          className="steam-cup-canvas"
          role="img"
          aria-label="A cup of coffee in window light, with glass-like steam rising from it. Move the pointer through the steam to push it."
        />
      )}
    </div>
  );
}
