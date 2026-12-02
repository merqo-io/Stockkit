// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AboutPage from './page';

describe('AboutPage', () => {
  it('renders the merqo origin story naming StockKit', () => {
    render(<AboutPage />);
    expect(screen.getByText('Why merqo')).toBeInTheDocument();
    expect(screen.getByText(/wedding, in the queue for a coffee cart/)).toBeInTheDocument();
    expect(screen.getByText(/reading this on StockKit/)).toBeInTheDocument();
  });

  it('links the CTA back to StockKit', () => {
    render(<AboutPage />);
    expect(screen.getByRole('link', { name: 'See StockKit' })).toHaveAttribute('href', '/');
  });

  it('renders the CTA with the shared touch-sized Button', () => {
    render(<AboutPage />);
    expect(screen.getByRole('link', { name: 'See StockKit' }).className).toContain(
      'pointer-coarse:h-12'
    );
  });
});
