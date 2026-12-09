// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SiteFooter } from './site-footer';

describe('SiteFooter', () => {
  it('reserves no BackToTop space by default and does when asked', () => {
    const { container, rerender } = render(<SiteFooter />);
    const footer = container.querySelector('footer')!;
    expect(footer.innerHTML).not.toContain('max-sm:pb-14');
    expect(footer.className).not.toContain('max-sm:pb-14');
    rerender(<SiteFooter reserveBackToTop />);
    const reserved = container.querySelector('footer')!;
    expect(reserved.outerHTML).toContain('max-sm:pb-14');
  });

  it('renders the Terms and Privacy legal links', () => {
    render(<SiteFooter />);

    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/legal/terms');
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/legal/privacy');
  });

  it('still shows the sign-in link when showSignIn is set, alongside the legal links', () => {
    render(<SiteFooter showSignIn />);

    expect(screen.getByRole('link', { name: 'Vendor sign in →' })).toHaveAttribute(
      'href',
      '/login'
    );
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/legal/terms');
  });

  it('renders the compact kit tagline and copyright', () => {
    render(<SiteFooter />);
    expect(screen.getByText('a merqo kit')).toBeInTheDocument();
    expect(screen.getByText('© 2026 merqo')).toBeInTheDocument();
  });

  it('links to the About page', () => {
    render(<SiteFooter />);
    expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about');
  });

  it('links to the public FAQ page', () => {
    render(<SiteFooter />);
    expect(screen.getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '/faq');
  });
});
