import { useEffect, useRef, useState } from 'react';
import './CremaCanvas.css';

// A top-down cup of espresso drawn with a WebGL fragment shader (no libraries).
// The crema drifts slowly; dragging the pointer stirs it; a click drops a ring of foam.
// Reduced motion: one still frame. No WebGL: a CSS gradient stand-in.

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;   // pointer in cup space (-1..1)
uniform float uStir;   // 0..1, how hard the pointer is moving
uniform vec3 uDrop;    // xy: where foam was dropped, z: seconds since the drop
uniform float uPool;   // 1: no cup, the crema fills the whole canvas (section background)

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * min(uRes.x, uRes.y));
  if (uPool > 0.5) p *= 0.55;
  float r = uPool > 0.5 ? 0.0 : length(p);
  float aa = 2.0 / min(uRes.x, uRes.y);

  const float LIQUID = 0.76;
  const float RIM = 0.985;

  vec3 porcelain = vec3(0.965, 0.957, 0.945);
  vec3 extraction = vec3(0.165, 0.086, 0.031);
  vec3 crema = vec3(0.620, 0.392, 0.200);
  vec3 cremaLight = vec3(0.820, 0.600, 0.360);
  vec3 foam = vec3(0.914, 0.863, 0.776);

  // Porcelain rim: light from the top left, a soft lip where it meets the coffee.
  float shade = 0.5 + 0.5 * dot(normalize(p + 1e-4), normalize(vec2(-0.6, 0.8)));
  vec3 rim = porcelain * (0.93 + 0.07 * shade);
  rim *= 1.0 - 0.10 * smoothstep(LIQUID + 0.06, LIQUID, r);

  // Crema: slow rotation, a swirl around the pointer, domain-warped noise for the marbling.
  float t = uTime;
  float ang = uPool > 0.5 ? 0.03 * t : 0.10 * t * (1.0 - r);
  float d = length(p - uMouse);
  ang += uStir * 1.6 * exp(-d * d * 7.0);
  vec2 q = rot(ang) * p;

  // Foam drop: a ring that spreads and fades; it also pushes the surface outwards.
  float dt = uDrop.z;
  float ring = 0.0;
  if (dt < 5.0) {
    vec2 fromDrop = q - uDrop.xy;
    float dd = length(fromDrop);
    float front = dt * 0.22;
    ring = exp(-pow((dd - front) * 14.0, 2.0)) * (1.0 - dt / 5.0);
    q += normalize(fromDrop + 1e-4) * ring * 0.04;
  }

  vec2 w = vec2(fbm(q * 2.6 + vec2(0.0, t * 0.04)), fbm(q * 2.6 + vec2(5.2, 1.3) - t * 0.03));
  float marble = fbm(q * 3.4 + 2.2 * w);
  float tiger = fbm(q * 13.0 + 3.0 * w);

  vec3 liquid = mix(crema, cremaLight, smoothstep(0.38, 0.72, marble));
  liquid = mix(liquid, extraction * 2.1, smoothstep(0.56, 0.80, tiger) * 0.55);   // tiger striping
  liquid = mix(liquid, extraction * 1.6, smoothstep(0.42, LIQUID, r) * 0.55);       // thin crema at the wall
  liquid = mix(liquid, foam, ring * 0.65);
  if (uPool > 0.5) {
    gl_FragColor = vec4(liquid, 1.0);
    return;
  }
  liquid += vec3(1.0) * 0.10 * smoothstep(0.32, 0.0, length(p - vec2(-0.28, 0.32))); // window reflection
  liquid += vec3(1.0) * 0.06 * smoothstep(0.012, 0.0, abs(r - LIQUID + 0.008));      // meniscus

  float inLiquid = smoothstep(LIQUID + aa, LIQUID - aa, r);
  vec3 color = mix(rim, liquid, inLiquid);
  float alpha = smoothstep(RIM + aa, RIM - aa, r);
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

export default function CremaCanvas({ className = '', pool = false }) {
  const canvasRef = useRef(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: true });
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

    const u = (name) => gl.getUniformLocation(program, name);
    const uRes = u('uRes');
    const uTime = u('uTime');
    const uMouse = u('uMouse');
    const uStir = u('uStir');
    const uDrop = u('uDrop');
    gl.uniform1f(u('uPool'), pool ? 1 : 0);

    // as a background the cards sit on top, so listen to the whole section for stirring
    const surface = pool ? canvas.closest('section') || canvas : canvas;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pointer = { x: 0, y: 0, lastX: 0, lastY: 0, stir: 0 };
    const drop = { x: 0, y: 0, at: -100 };
    let frame = 0;
    let visible = true;
    const start = performance.now();

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function toCup(event) {
      const box = canvas.getBoundingClientRect();
      const size = Math.min(box.width, box.height) / 2;
      const scale = pool ? 0.55 : 1; // the pool is zoomed out by the same amount in the shader
      return {
        x: ((event.clientX - box.left - box.width / 2) / size) * scale,
        y: (-(event.clientY - box.top - box.height / 2) / size) * scale,
      };
    }

    function draw(now) {
      const seconds = reduceMotion ? 12 : (now - start) / 1000;
      pointer.stir *= 0.94;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, seconds);
      gl.uniform2f(uMouse, pointer.x, pointer.y);
      gl.uniform1f(uStir, Math.min(pointer.stir, 1));
      gl.uniform3f(uDrop, drop.x, drop.y, seconds - drop.at);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function loop(now) {
      if (visible) draw(now);
      frame = requestAnimationFrame(loop);
    }

    function onMove(event) {
      const point = toCup(event);
      const speed = Math.hypot(point.x - pointer.lastX, point.y - pointer.lastY);
      pointer.stir = Math.min(1, pointer.stir + speed * 3);
      pointer.x = point.x;
      pointer.y = point.y;
      pointer.lastX = point.x;
      pointer.lastY = point.y;
    }

    function onClick(event) {
      const point = toCup(event);
      if (Math.hypot(point.x, point.y) > 0.76) return;
      drop.x = point.x;
      drop.y = point.y;
      drop.at = (performance.now() - start) / 1000;
    }

    resize();
    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (reduceMotion) draw(performance.now());
    });
    resizeObserver.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    intersection.observe(canvas);

    if (reduceMotion) {
      draw(performance.now());
    } else {
      surface.addEventListener('pointermove', onMove);
      if (!pool) canvas.addEventListener('click', onClick);
      frame = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      surface.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('click', onClick);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [pool]);

  return (
    <div className={`crema ${pool ? 'crema-pool' : ''} ${className}`}>
      {fallback ? (
        <div className="crema-fallback" role="img" aria-label="A cup of espresso seen from above" />
      ) : (
        <canvas ref={canvasRef} className="crema-canvas" role="img" aria-label="A cup of espresso seen from above. Move the pointer to stir it." />
      )}
    </div>
  );
}
