import { beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardLayout from './layout';

const {
  getUserMock,
  fromMock,
  createServerClientMock,
  resolveVendorNameMock,
  stampTourSeenMock,
  ensureVendorRowMock,
} = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  fromMock: vi.fn(),
  createServerClientMock: vi.fn(),
  resolveVendorNameMock: vi.fn(),
  stampTourSeenMock: vi.fn(),
  ensureVendorRowMock: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: createServerClientMock,
}));

vi.mock('@/lib/vendor-name', () => ({
  resolveVendorName: resolveVendorNameMock,
}));

vi.mock('@/lib/ensure-vendor-row', () => ({
  ensureVendorRow: ensureVendorRowMock,
}));

vi.mock('@/lib/tour-prefs', () => ({
  stampTourSeen: stampTourSeenMock,
}));

vi.mock('@/components/dashboard-tour', () => ({
  DashboardTour: () => null,
}));

// The legal-acceptance gate has its own suite (legal-gate.test.ts); stubbed
// here so this test stays focused on layout.tsx's header composition and
// doesn't reach for a real service-role client.
vi.mock('@/lib/legal-gate', () => ({
  requireCurrentLegalAcceptance: vi.fn(async () => {}),
}));

// No live Supabase project is configured in this environment (see AGENTS.md);
// publicEnv throws fast on missing env vars at *import* time — layout.tsx
// transitively imports dashboard-nav.tsx, which imports the browser Supabase
// client, so this needs isolating the same way dashboard-nav.dom.test.tsx does.
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signOut: vi.fn() } }),
}));

beforeEach(() => {
  getUserMock.mockReset();
  fromMock.mockReset();
  resolveVendorNameMock.mockReset();
  stampTourSeenMock.mockReset().mockResolvedValue(undefined);
  ensureVendorRowMock.mockReset().mockResolvedValue('Seeded Name');
  createServerClientMock.mockReset().mockResolvedValue({
    auth: { getUser: getUserMock },
    from: fromMock,
  });
});

function mockVendorRow(data: { name: string; tour_seen_at?: string | null }) {
  fromMock.mockReturnValue({
    select: () => ({
      eq: () => ({
        maybeSingle: () => Promise.resolve({ data }),
      }),
    }),
  });
}

describe('DashboardLayout', () => {
  it("passes resolveVendorName's shared-profile result to DashboardNav, not the local vendors.name", async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', user_metadata: { avatar_url: null } } },
    });
    mockVendorRow({ name: 'Stale Local Name' });
    resolveVendorNameMock.mockResolvedValue('Ah Huat Chicken Rice');

    const element = await DashboardLayout({ children: null });

    expect(resolveVendorNameMock).toHaveBeenCalledWith(expect.anything(), 'v1', 'Stale Local Name');
    const header = (
      element.props.children as { props: { children: { props: { accountLabel: string } } } }[]
    )[0];
    const dashboardNav = header.props.children;
    expect(dashboardNav.props.accountLabel).toBe('Ah Huat Chicken Rice');
  });

  it('falls back to the email local part, never the full email, when the stall name is blank', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', email: 'huat@example.com', user_metadata: {} } },
    });
    mockVendorRow({ name: '  ' });
    resolveVendorNameMock.mockResolvedValue('  ');

    const element = await DashboardLayout({ children: null });

    const header = (
      element.props.children as { props: { children: { props: { accountLabel: string } } } }[]
    )[0];
    expect(header.props.children.props.accountLabel).toBe('huat');
  });

  it('passes seen=false to DashboardTour when tour_seen_at is null', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', user_metadata: {} } },
    });
    mockVendorRow({ name: 'Ah Huat', tour_seen_at: null });
    resolveVendorNameMock.mockResolvedValue('Ah Huat');

    const { default: DashboardLayout } = await import('./layout');
    const element = await DashboardLayout({ children: null });

    const children = element.props.children as { props: { seen?: boolean } }[];
    const dashboardTour = children[children.length - 1];
    expect(dashboardTour.props.seen).toBe(false);
  });

  it('passes seen=true to DashboardTour when tour_seen_at is set', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', user_metadata: {} } },
    });
    mockVendorRow({ name: 'Ah Huat', tour_seen_at: '2026-01-01T00:00:00Z' });
    resolveVendorNameMock.mockResolvedValue('Ah Huat');

    const { default: DashboardLayout } = await import('./layout');
    const element = await DashboardLayout({ children: null });

    const children = element.props.children as { props: { seen?: boolean } }[];
    const dashboardTour = children[children.length - 1];
    expect(dashboardTour.props.seen).toBe(true);
  });

  it('durably stamps tour_seen_at when it is null', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', user_metadata: {} } },
    });
    mockVendorRow({ name: 'Ah Huat', tour_seen_at: null });
    resolveVendorNameMock.mockResolvedValue('Ah Huat');

    const { default: DashboardLayout } = await import('./layout');
    await DashboardLayout({ children: null });

    expect(stampTourSeenMock).toHaveBeenCalledWith(expect.anything(), 'v1');
  });

  it('creates the missing vendor row before stamping the tour, and uses its name', async () => {
    const user = { id: 'v1', user_metadata: {} };
    getUserMock.mockResolvedValue({ data: { user } });
    fromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: null }),
        }),
      }),
    });
    resolveVendorNameMock.mockResolvedValue('Seeded Name');

    const { default: DashboardLayout } = await import('./layout');
    await DashboardLayout({ children: null });

    expect(ensureVendorRowMock).toHaveBeenCalledWith(expect.anything(), user);
    expect(stampTourSeenMock).toHaveBeenCalledWith(expect.anything(), 'v1');
    expect(ensureVendorRowMock.mock.invocationCallOrder[0]).toBeLessThan(
      stampTourSeenMock.mock.invocationCallOrder[0]
    );
    expect(resolveVendorNameMock).toHaveBeenCalledWith(expect.anything(), 'v1', 'Seeded Name');
  });

  it('does not touch the vendor row when it already exists', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', user_metadata: {} } },
    });
    mockVendorRow({ name: 'Ah Huat', tour_seen_at: null });
    resolveVendorNameMock.mockResolvedValue('Ah Huat');

    const { default: DashboardLayout } = await import('./layout');
    await DashboardLayout({ children: null });

    expect(ensureVendorRowMock).not.toHaveBeenCalled();
  });

  it('does not re-stamp tour_seen_at once it is already set', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', user_metadata: {} } },
    });
    mockVendorRow({ name: 'Ah Huat', tour_seen_at: '2026-01-01T00:00:00Z' });
    resolveVendorNameMock.mockResolvedValue('Ah Huat');

    const { default: DashboardLayout } = await import('./layout');
    await DashboardLayout({ children: null });

    expect(stampTourSeenMock).not.toHaveBeenCalled();
  });

  it('wraps DashboardNav in a `display: contents` element, not a box-generating one', async () => {
    // @merqo/ui's DashboardNav renders its own sticky <header> internally.
    // Wrapping it in another box-generating element (e.g. this layout's old
    // own <header>) nests a <header> inside a <header> and breaks the inner
    // one's `position: sticky` (no room in its containing block to shift) —
    // the wrapper here must stay `contents` so it doesn't generate a box.
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', user_metadata: { avatar_url: null } } },
    });
    mockVendorRow({ name: 'Ah Huat' });
    resolveVendorNameMock.mockResolvedValue('Ah Huat');

    const { default: DashboardLayout } = await import('./layout');
    const element = await DashboardLayout({ children: null });

    const wrapper = (element.props.children as { type: string; props: { className: string } }[])[0];
    expect(wrapper.type).toBe('div');
    expect(wrapper.props.className).toContain('contents');
    expect(wrapper.props.className).toContain('print:hidden');
  });

  it('sends a signed-out visitor to /login before reading anything', async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });

    await expect(DashboardLayout({ children: null })).rejects.toThrow('NEXT_REDIRECT');
    expect(fromMock).not.toHaveBeenCalled();
    expect(ensureVendorRowMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a string', 'https://cdn.example.com/a.png', 'https://cdn.example.com/a.png'],
    ['not a string', { url: 'x' }, null],
  ])('passes the avatar on only when it is %s', async (_name, stored, expected) => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'v1', user_metadata: { avatar_url: stored } } },
    });
    mockVendorRow({ name: 'Ah Huat' });
    resolveVendorNameMock.mockResolvedValue('Ah Huat');

    const element = await DashboardLayout({ children: null });

    const header = (
      element.props.children as { props: { children: { props: { avatarUrl: unknown } } } }[]
    )[0];
    expect(header.props.children.props.avatarUrl).toBe(expected);
  });
});
