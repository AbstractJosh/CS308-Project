import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Footer from '../src/components/Footer.jsx';

function renderFooter() {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Footer />
    </MemoryRouter>
  );
}

describe('Footer', () => {
  it('links to the shop and the info pages', () => {
    renderFooter();
    const links = {
      'Shop all': '/shop',
      Delivery: '/help',
      Returns: '/help/returns',
      Payment: '/help/payment',
      'About us': '/about',
      Terms: '/terms',
      Privacy: '/privacy',
    };
    for (const [name, href] of Object.entries(links)) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('ends with the wordmark over the video band', () => {
    const { container } = renderFooter();
    expect(screen.getByText('Crema & Co.', { selector: '.site-footer-wordmark' })).toBeInTheDocument();
    expect(container.querySelector('video')).toHaveAttribute('poster', '/videos/home-bottom-beans.jpg');
  });
});
