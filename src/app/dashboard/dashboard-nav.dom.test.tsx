// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ActionResult } from '@merqo/ui/kit-api';
import { DashboardNav } from './dashboard-nav';

// No live Supabase project is configured in this environment (see AGENTS.md);
// `publicEnv` throws fast on missing env vars at *import* time, not just when
// a client is constructed — so isolate the client-side sign-out call the same
// way profile-form.dom.test.tsx isolates its own server actions.
const { signOutMock } = vi.hoisted(() => ({
  signOutMock: vi.fn(async (): Promise<void> => undefined),
}));
vi.mock('@/app/actions/auth', () => ({ signOutAction: signOutMock }));

const { submitFeedbackActionMock } = vi.hoisted(() => ({
  submitFeedbackActionMock: vi.fn(async (_input: unknown): Promise<ActionResult> => ({
    success: true,
  })),
}));
vi.mock('@/app/actions/feedback', () => ({
  submitFeedbackAction: submitFeedbackActionMock,
}));

const { submitSupportMessageActionMock } = vi.hoisted(() => ({
  submitSupportMessageActionMock: vi.fn(async (_input: unknown): Promise<ActionResult> => ({
    success: true,
  })),
}));
vi.mock('@/app/actions/support', () => ({
  submitSupportMessageAction: submitSupportMessageActionMock,
}));

const { pathnameMock, routerPushMock, routerRefreshMock } = vi.hoisted(() => ({
  pathnameMock: vi.fn(() => '/dashboard'),
  routerPushMock: vi.fn(),
  routerRefreshMock: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPushMock, refresh: routerRefreshMock }),
  usePathname: () => pathnameMock(),
}));

// Decorations follow the calendar, so the clock is pinned: ORDINARY_DAY by
// default, CHRISTMAS_DAY where a run is wanted.
const ORDINARY_DAY = new Date('2027-04-15T04:00:00Z');
const CHRISTMAS_DAY = new Date('2026-12-10T04:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(ORDINARY_DAY);
});

afterEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  signOutMock.mockReset();
  signOutMock.mockResolvedValue(undefined);
  submitFeedbackActionMock.mockReset();
  submitFeedbackActionMock.mockResolvedValue({ success: true });
  submitSupportMessageActionMock.mockReset();
  submitSupportMessageActionMock.mockResolvedValue({ success: true });
  pathnameMock.mockReturnValue('/dashboard');
  routerPushMock.mockReset();
  routerRefreshMock.mockReset();
});

describe('DashboardNav', () => {
  it('renders exactly one sticky <header>, not nested inside another', () => {
    // Regression test for the qkit migration's nested-<header> bug: the
    // dashboard layout used to wrap this component in its own <header>;
    // @merqo/ui's DashboardNav renders its own internal <header>, so a
    // second wrapping <header> would nest two and break `position: sticky`.
    const { container } = render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    const headers = container.querySelectorAll('header');
    expect(headers).toHaveLength(1);
    expect(headers[0].className).toMatch(/sticky/);
    expect(headers[0].className).toMatch(/backdrop-blur-md/);
  });

  it('shows the wordmark linking to /dashboard', () => {
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    const wordmark = screen.getByRole('link', { name: 'StockKit' });
    expect(wordmark).toHaveAttribute('href', '/dashboard');
  });

  it('shows inline Overview and Products nav links', () => {
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Products' })).toHaveAttribute(
      'href',
      '/dashboard/products'
    );
    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'href',
      '/dashboard/reports'
    );
    expect(screen.getByRole('link', { name: 'QKit' })).toHaveAttribute('href', '/dashboard/qkit');
  });

  it('highlights Products as active when on a products route', () => {
    pathnameMock.mockReturnValue('/dashboard/products');
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    const productsLink = screen.getByRole('link', { name: 'Products' });
    expect(productsLink.className).toMatch(/text-primary/);
  });

  it('marks the active link with aria-current, not colour alone', () => {
    pathnameMock.mockReturnValue('/dashboard/products');
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    expect(screen.getByRole('link', { name: 'Products' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
  });

  it('shows the account label on the account menu trigger', () => {
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    expect(screen.getAllByText('Ah Huat Chicken Rice').length).toBeGreaterThan(0);
  });

  it('has data-tour="nav-account" on the account trigger and "nav-menu" on the burger', () => {
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    expect(screen.getByRole('button', { name: /account menu/i })).toHaveAttribute(
      'data-tour',
      'nav-account'
    );
    expect(screen.getByRole('button', { name: /mobile navigation menu/i })).toHaveAttribute(
      'data-tour',
      'nav-menu'
    );
  });

  it('signs out through the shared server action, opened and tapped by touch', async () => {
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    await user.pointer({
      keys: '[TouchA]',
      target: screen.getByRole('button', { name: /account menu/i }),
    });
    await user.pointer({
      keys: '[TouchA]',
      target: await screen.findByRole('menuitem', { name: /sign out/i }),
    });
    await waitFor(() => expect(signOutMock).toHaveBeenCalledOnce());
  });

  it('shows an inline error when the sign-out action rejects', async () => {
    signOutMock.mockRejectedValueOnce(new Error('Session already expired'));
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /sign out/i }));

    expect(await screen.findByText('Session already expired')).toBeTruthy();
  });

  it('submits feedback via submitFeedbackAction with {nps, message}, adapting the {success,error} result to a thrown error on failure', async () => {
    submitFeedbackActionMock.mockResolvedValueOnce({ success: false, error: 'Server error' });
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /feedback/i }));

    await user.click(screen.getByRole('radio', { name: '9' }));
    await user.type(screen.getByLabelText(/message/i), 'Great app');
    await user.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() =>
      expect(submitFeedbackActionMock).toHaveBeenCalledWith({ nps: 9, message: 'Great app' })
    );
    expect(await screen.findByText('Server error')).toBeTruthy();
  });

  it('submits a support request via submitSupportMessageAction with {category, body}', async () => {
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /get help/i }));

    await user.click(screen.getByRole('radio', { name: /account/i }));
    await user.type(screen.getByLabelText(/message/i), "Can't sign in.");
    await user.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() =>
      expect(submitSupportMessageActionMock).toHaveBeenCalledWith({
        category: 'account',
        body: "Can't sign in.",
      })
    );
  });

  it('account menu has Switch products, Profile, Plan, Get help, Feedback, Theme, Text size, then Sign out', async () => {
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    const menuItems = screen.getAllByRole('menuitem');
    expect(menuItems.map((item) => item.textContent)).toEqual([
      'Switch products',
      'Profile',
      'Plan',
      'Get help',
      'Feedback',
      'Theme · System',
      'Text size · 100%',
      'Sign out',
    ]);
  });

  it('shows the Preferences label and Text size submenu when the account menu opens', async () => {
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    expect(screen.getByText('Preferences')).toBeInTheDocument();
    expect(screen.getByText('Text size · 100%')).toBeInTheDocument();
  });

  it('passes switchKits through to the account menu, listing the other three live kits', async () => {
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByText(/switch products/i));

    expect(await screen.findByRole('menuitem', { name: 'QKit' })).toHaveAttribute(
      'href',
      'https://qkit.merqo.io'
    );
    expect(screen.getByRole('menuitem', { name: 'LoopKit' })).toHaveAttribute(
      'href',
      'https://loopkit.merqo.io'
    );
    expect(screen.getByRole('menuitem', { name: 'PayKit' })).toHaveAttribute(
      'href',
      'https://paykit.merqo.io'
    );
  });

  it('has a burger button hidden at sm and up', () => {
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    const burger = screen.getByRole('button', { name: /mobile navigation menu/i });
    expect(burger.className).toMatch(/sm:hidden/);
  });

  it('accepts an avatarUrl prop without crashing (jsdom cannot exercise the real image-load path)', () => {
    render(
      <DashboardNav
        accountLabel="Ah Huat Chicken Rice"
        avatarUrl="https://x.supabase.co/avatar.png"
      />
    );
    expect(screen.getByRole('button', { name: /account menu/i })).toBeTruthy();
  });

  it('opens the mobile links panel from the burger', async () => {
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat Chicken Rice" />);
    await user.click(screen.getByRole('button', { name: /mobile navigation menu/i }));
    const links = screen.getAllByRole('link', { name: 'Products' });
    expect(links).toHaveLength(2);
  });
});

describe('DashboardNav festive switch', () => {
  beforeEach(() => {
    vi.setSystemTime(CHRISTMAS_DAY);
  });

  const openMenu = async () => {
    const user = userEvent.setup();
    render(<DashboardNav accountLabel="Ah Huat" />);
    await user.pointer({
      keys: '[TouchA]',
      target: screen.getByRole('button', { name: /account menu/i }),
    });
  };
  const row = () => screen.queryByRole('menuitem', { name: /Festive decorations/ });

  it('offers the decorations choice in the account menu during a run', async () => {
    await openMenu();
    expect(row()).toHaveTextContent('Subtle');
  });

  it('offers no choice outside a run', async () => {
    vi.setSystemTime(ORDINARY_DAY);
    await openMenu();
    expect(screen.getByRole('menuitem', { name: /Theme/ })).toBeInTheDocument();
    expect(row()).toBeNull();
  });
});
