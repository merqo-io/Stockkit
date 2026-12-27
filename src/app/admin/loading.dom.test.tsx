// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import ActivityLoading from './activity/loading';
import Loading from './loading';
import VendorLoading from './vendors/[id]/loading';
import VendorsLoading from './vendors/loading';

describe('Admin Loading', () => {
  it('announces itself as a status', () => {
    render(<Loading />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Loading');
  });

  it('outlines the overview with the shared skeleton', () => {
    const { container } = render(<Loading />);
    expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(container.querySelector('[data-slot="skeleton"]')).toBeTruthy();
  });
});

describe('admin route outlines', () => {
  it.each([
    ['vendors', VendorsLoading, 'Vendors'],
    ['activity', ActivityLoading, 'Activity'],
  ])('keeps the %s title while loading', (_route, Outline, title) => {
    render(<Outline />);
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
  });

  it('announces the vendor page as loading', () => {
    render(<VendorLoading />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Loading');
  });
});
