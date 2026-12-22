import { describe, it, expect } from 'vitest';
import { edgePull, lensPixels } from '../src/utils/lens.js';

// The displacement map of the glass: 128 leaves a pixel where it is, above 128 shows what lies
// further right (or down), below 128 what lies further left (or up).
describe('lensPixels', () => {
  const [width, height] = [100, 60];
  const pixels = lensPixels(width, height, 12, 10);
  const at = (x, y) => [...pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 2)];

  it('leaves the middle alone', () => {
    expect(at(50, 30)).toEqual([128, 128]);
    expect(at(15, 30)).toEqual([128, 128]);
  });

  it('bends every edge towards the middle', () => {
    expect(at(0, 30)[0]).toBeGreaterThan(200);
    expect(at(99, 30)[0]).toBeLessThan(56);
    expect(at(50, 0)[1]).toBeGreaterThan(200);
    expect(at(50, 59)[1]).toBeLessThan(56);
  });

  it('bends a corner both ways', () => {
    const [x, y] = at(4, 4);
    expect(x).toBeGreaterThan(128);
    expect(y).toBe(x);
  });

  it('bends most on the edge and not at all past the bezel', () => {
    expect(edgePull(0, 10)).toBe(1);
    expect(edgePull(5, 10)).toBeGreaterThan(0);
    expect(edgePull(5, 10)).toBeLessThan(0.5);
    expect(edgePull(10, 10)).toBe(0);
  });
});
