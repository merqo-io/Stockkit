// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardTour } from './dashboard-tour';

// The tour mechanism itself (driver.js lifecycle, auto-run/replay timing,
// mark-seen-once semantics, popover styling) is owned and tested by
// @merqo/ui's own DashboardTour. This file's job is narrower: confirm
// stockkit wires the right props through to it.
const mocks = vi.hoisted(() => {
  const state = { pathname: '/dashboard', lastProps: null as unknown, mobile: false };
  return {
    state,
    push: vi.fn(),
    markTourSeen: vi.fn(),
    SharedDashboardTour: vi.fn((props: unknown) => {
      state.lastProps = props;
      return null;
    }),
  };
});

vi.mock('@merqo/ui', () => ({
  DashboardTour: mocks.SharedDashboardTour,
  useMediaQuery: () => mocks.state.mobile,
}));
vi.mock('@/app/dashboard/tour-actions', () => ({
  markTourSeen: mocks.markTourSeen,
}));
vi.mock('next/navigation', () => ({
  usePathname: () => mocks.state.pathname,
  useRouter: () => ({ push: mocks.push }),
}));

type DashboardTourProps = {
  steps: unknown;
  seen: boolean;
  onFirstSeen: () => Promise<void>;
  isHomeRoute: boolean;
  navigateHome: () => void;
  scopeClassName: string;
};
const props = () => mocks.state.lastProps as DashboardTourProps;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.pathname = '/dashboard';
  mocks.state.lastProps = null;
  mocks.state.mobile = false;
});

describe('DashboardTour', () => {
  it('passes a steps resolver that picks the desktop or mobile list by viewport', () => {
    render(<DashboardTour exampleIndicator="trusted-example" seen={false} />);
    expect(typeof props().steps).toBe('function');
    expect((props().steps as () => unknown[])()).toHaveLength(4);

    mocks.state.mobile = true;
    render(<DashboardTour exampleIndicator="trusted-example" seen={false} />);
    expect((props().steps as () => unknown[])()).toHaveLength(3);
  });

  it('passes seen through unchanged', () => {
    render(<DashboardTour exampleIndicator="trusted-example" seen={true} />);
    expect(props().seen).toBe(true);

    render(<DashboardTour exampleIndicator="trusted-example" seen={false} />);
    expect(props().seen).toBe(false);
  });

  it('navigateHome pushes to /dashboard', () => {
    render(<DashboardTour exampleIndicator="trusted-example" seen={true} />);
    props().navigateHome();
    expect(mocks.push).toHaveBeenCalledWith('/dashboard');
  });

  it('isHomeRoute is false off the exact /dashboard route', () => {
    mocks.state.pathname = '/dashboard/products';
    render(<DashboardTour exampleIndicator="trusted-example" seen={true} />);
    expect(props().isHomeRoute).toBe(false);
  });

  it('isHomeRoute is true on /dashboard', () => {
    render(<DashboardTour exampleIndicator="trusted-example" seen={true} />);
    expect(props().isHomeRoute).toBe(true);
  });

  it('onFirstSeen is wired to markTourSeen', () => {
    render(<DashboardTour exampleIndicator="trusted-example" seen={true} />);
    expect(props().onFirstSeen).toBe(mocks.markTourSeen);
  });

  it('scopeClassName is stockkit-tour', () => {
    render(<DashboardTour exampleIndicator="trusted-example" seen={true} />);
    expect(props().scopeClassName).toBe('stockkit-tour');
  });
});
