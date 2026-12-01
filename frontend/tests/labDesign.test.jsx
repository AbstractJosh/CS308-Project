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
  it('shows the hero, falls back without WebGL and lists popular products', async () => {
    vi.doMock('../src/api/endpoints.js', () => ({
      productsApi: {
        list: () =>
          Promise.resolve({
            products: [
              { id: 1, name: 'Quiet one', popularity: 1, price: 100, serialNumber: 'A', category: { name: 'Coffee' } },
              { id: 2, name: 'Best seller', popularity: 9, price: 200, serialNumber: 'B', category: { name: 'Coffee' } },
            ],
          }),
      },
    }));
    vi.doMock('../src/context/CartContext.jsx', () => ({ useCart: () => ({ cart: { itemCount: 2 } }) }));
    const { default: LabPage } = await import('../src/pages/LabPage.jsx');

    render(
      <MemoryRouter>
        <LabPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Espresso at home, done properly.');
    expect(screen.getByRole('img', { name: /steam rising/i })).toHaveClass('steam-cup-fallback');
    expect(screen.getByRole('img', { name: /espresso seen from above/i })).toHaveClass('crema-fallback');
    expect(screen.getByLabelText('Cart, 2 items')).toBeInTheDocument();
    const names = await screen.findAllByText(/Quiet one|Best seller/);
    expect(names[0]).toHaveTextContent('Best seller');
    expect(await screen.findByText('See all 2 products')).toBeInTheDocument();
    expect(document.body).toHaveClass('lab-mode');
  });
});
