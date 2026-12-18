import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// The hero glass follows the pointer; with reduced motion it must stay still.
const glassProps = [];
vi.mock('../src/components/GlassPane.jsx', () => ({
  default: (props) => {
    glassProps.push(props);
    return <div>{props.children}</div>;
  },
}));
vi.mock('../src/api/endpoints.js', () => import('./fixtures/fakeCatalog.js'));

afterEach(() => {
  vi.unstubAllGlobals();
  glassProps.length = 0;
});

describe('HomePage with reduced motion', () => {
  it('keeps every glass pane still', async () => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    const { default: HomePage } = await import('../src/pages/HomePage.jsx');
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <HomePage />
      </MemoryRouter>
    );
    expect(glassProps.length).toBeGreaterThan(0);
    expect(glassProps.some((props) => props.wobble)).toBe(false);
  });
});
