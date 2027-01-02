import { describe, expect, it, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RAMP, portafilter, renderPortafilter } from '../src/utils/asciiPortafilter.js';
import { blobAt, makeBlob } from '../src/components/SteamCup.jsx';

// jsdom has no WebGL, no ResizeObserver and no IntersectionObserver: give it small stand-ins.
beforeAll(() => {
  class Observer {
    observe() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = globalThis.ResizeObserver || Observer;
  globalThis.IntersectionObserver = globalThis.IntersectionObserver || Observer;
  window.matchMedia =
    window.matchMedia || ((query) => ({ matches: false, media: query, addListener() {}, removeListener() {} }));
  HTMLCanvasElement.prototype.getContext = () => null;
});

describe('ASCII portafilter (SCRUM-136)', () => {
  it('returns exactly the asked number of rows and columns', () => {
    const lines = renderPortafilter(40, 16, 0.5).split('\n');
    expect(lines).toHaveLength(16);
    lines.forEach((line) => expect(line).toHaveLength(40));
  });

  it('uses only characters from the brightness ramp', () => {
    const text = renderPortafilter(40, 16, 1.2).replace(/\n/g, '');
    [...text].forEach((char) => expect(RAMP).toContain(char));
  });

  it('draws something in the middle and leaves the corners empty', () => {
    const lines = renderPortafilter(60, 24, 0.9).split('\n');
    expect(lines.join('').trim().length).toBeGreaterThan(100);
    expect(lines[0][0]).toBe(' ');
    expect(lines[23][59]).toBe(' ');
  });

  it('changes the picture when the angle changes', () => {
    expect(renderPortafilter(60, 24, 0)).not.toBe(renderPortafilter(60, 24, 1.5));
  });

  it('the shape has a hollow basket with a screen, a grip, and nothing far away', () => {
    expect(portafilter(0.55, 0, 0)).toBeLessThan(0); // inside the basket wall
    expect(portafilter(0, 0.05, 0)).toBeGreaterThan(0); // the basket is hollow
    expect(portafilter(0, -0.115, 0)).toBeLessThan(0); // the filter screen at the bottom
    expect(portafilter(0, 0.09, 1.3)).toBeLessThan(0); // the grip
    expect(portafilter(5, 5, 5)).toBeGreaterThan(1);
  });
});

describe('Steam puffs', () => {
  it('rise from the cup, grow and then disappear', () => {
    const blob = makeBlob(3, 10);
    const start = blobAt(blob, 10.01);
    const middle = blobAt(blob, 10 + blob.life / 2);
    expect(middle.y).toBeGreaterThan(start.y);
    expect(middle.r).toBeGreaterThan(start.r);
    expect(blobAt(blob, 10 + blob.life + 0.1)).toBeNull();
    expect(blobAt(blob, 9)).toBeNull();
  });

  it('follow the push from the pointer', () => {
    const blob = makeBlob(2, 0);
    const before = blobAt(blob, 2);
    blob.push.x = 0.2;
    expect(blobAt(blob, 2).x).toBeCloseTo(before.x + 0.2);
  });
});

describe('Lab page', () => {
  it('tells the story in five chapters, one per shop section', async () => {
    vi.doMock('../src/context/CartContext.jsx', () => ({ useCart: () => ({ cart: { itemCount: 2 } }) }));
    const { default: LabPage } = await import('../src/pages/LabPage.jsx');

    render(
      <MemoryRouter>
        <LabPage />
      </MemoryRouter>,
    );

    // chapter 1's title is the page's main heading; the other four are h2
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('It starts with a bean.');
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Grind it fresh.',
      'Brew it by hand.',
      'Or pull a proper espresso.',
      'Serve it well.',
    ]);
    // each chapter ends with a button to its shop section
    expect(screen.getByRole('link', { name: 'Shop coffee' })).toHaveAttribute('href', '/shop/coffee');
    expect(screen.getByRole('link', { name: 'Shop accessories' })).toHaveAttribute('href', '/shop/accessories');
    // the big numbers are decoration, hidden from screen readers
    expect(screen.getByText('01')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('05')).toHaveAttribute('aria-hidden', 'true');
    // four chapters play a silent looping video with a still frame first; chapter 03 has a photo
    const videos = document.querySelectorAll('video');
    expect(videos).toHaveLength(4);
    const beans = screen.getByLabelText('Roasted coffee beans falling in slow motion');
    expect(beans).toHaveAttribute('src', '/videos/lab/01-beans.mp4');
    expect(beans).toHaveAttribute('poster', '/videos/lab/01-beans.jpg');
    expect(beans.muted).toBe(true);
    expect(beans.loop).toBe(true);
    expect(screen.getByRole('img', { name: 'A moka pot' })).toHaveAttribute('src', '/images/products/CRM-FP-5001/01.jpg');
    expect(screen.getByLabelText('Cart, 2 items')).toBeInTheDocument();
    expect(document.body).toHaveClass('lab-mode');
  });
});
