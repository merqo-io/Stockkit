// @vitest-environment jsdom
// layout.test.tsx inspects the element tree; this file renders it, for the
// festive decorations.
import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DashboardLayout from './layout';

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'v1', user_metadata: {} } } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { name: 'Ah Huat', tour_seen_at: '2026-01-01T00:00:00Z' },
          }),
        }),
      }),
    }),
  }),
}));
vi.mock('@/lib/vendor-name', () => ({ resolveVendorName: async () => 'Ah Huat' }));
vi.mock('@/components/dashboard-tour', () => ({ DashboardTour: () => null }));
vi.mock('@/lib/legal-gate', () => ({ requireCurrentLegalAcceptance: async () => {} }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signOut: vi.fn() } }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/dashboard',
  redirect: vi.fn(),
}));

// Decorations follow the calendar, so the clock is pinned: ORDINARY_DAY by
// default, CHRISTMAS_DAY where a run is wanted.
const ORDINARY_DAY = new Date('2027-04-15T04:00:00Z');
const CHRISTMAS_DAY = new Date('2026-12-10T04:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(ORDINARY_DAY);
  // jsdom has no matchMedia, which the festive strip reads to size itself.
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const page = () => DashboardLayout({ children: <div>page content</div> });

describe('DashboardLayout festive decorations', () => {
  beforeEach(() => {
    vi.setSystemTime(CHRISTMAS_DAY);
  });

  it('puts the strip between the nav and main, and the pattern last in main', async () => {
    const { container } = render(await page());

    const main = container.querySelector('main')!;
    expect(main.previousElementSibling).toHaveAttribute('data-festive', 'strip');
    expect(main.lastElementChild).toHaveAttribute('data-festive', 'backdrop');
    expect(main).toHaveClass('flex', 'flex-col', 'w-full', 'print:block');
  });

  it('hangs the ornament beside the wordmark, outside the link and its hover fade', async () => {
    const { container } = render(await page());

    const motif = container.querySelector('header .festive-beside')!;
    expect(motif).not.toBeNull();
    expect(motif.closest('a')).toBeNull();
  });

  it('includes the decorations in the server HTML', async () => {
    const html = renderToString(await page());

    expect(html).toContain('data-festive="strip"');
    expect(html).toContain('data-festive="backdrop"');
    expect(html).toContain('festive-beside');
  });

  it('renders nothing festive outside a run', async () => {
    vi.setSystemTime(ORDINARY_DAY);
    const { container } = render(await page());

    expect(container.querySelector('[data-festive], .festive-beside')).toBeNull();
    expect(container.querySelector('main')!.childElementCount).toBe(1);
  });
});
