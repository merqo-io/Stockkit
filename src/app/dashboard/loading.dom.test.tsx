// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import Loading from './loading';
import PlanLoading from './plan/loading';
import ProfileLoading from './profile/loading';

describe('Loading', () => {
  it('announces itself as a status', () => {
    render(<Loading />);
    expect(screen.getByRole('status').textContent).toContain('Loading…');
  });

  it('renders a page-shaped skeleton without a spinner', () => {
    const { container } = render(<Loading />);
    expect(screen.getByTestId('loading-tiles').children).toHaveLength(3);
    expect(screen.getByRole('status').querySelector('[data-slot="skeleton"]')).toBeTruthy();
    expect(container.querySelector('.animate-spin')).toBeNull();
  });

  it('uses the full width on the shared skeleton and the form width on form routes', () => {
    const full = render(<Loading />).container.firstElementChild;
    expect(full?.className).toContain('w-full');
    expect(full?.className).not.toContain('max-w');
    for (const FormLoading of [PlanLoading, ProfileLoading]) {
      const { container } = render(<FormLoading />);
      expect(container.firstElementChild?.className).toContain('max-w-lg');
    }
  });
});
