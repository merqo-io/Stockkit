// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReportsPage from './page';

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  movements: vi.fn(),
  rpc: vi.fn(),
  tier: vi.fn(),
  exportCsv: vi.fn(),
  downloadCsv: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    auth: { getUser: m.getUser },
    from: () => ({ select: () => ({ limit: m.movements }) }),
    rpc: m.rpc,
  }),
}));
vi.mock('@/lib/vendor-entitlement', () => ({ readVendorTier: m.tier }));
vi.mock('./actions', () => ({ exportStockListCsv: m.exportCsv }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock('@merqo/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@merqo/ui')>()),
  downloadCsv: m.downloadCsv,
}));

const day = (date: string, value: number, extra: object = {}) => ({
  day: date,
  value_cents: value,
  estimated: false,
  includes_archived: false,
  waste_cents: 0,
  waste_estimated: false,
  restock_cents: 0,
  restock_estimated: false,
  ...extra,
});

const SERIES = [
  day('2026-12-23', 1000, { waste_cents: 150.4, restock_cents: 2000 }),
  day('2026-12-24', 1500, { waste_cents: 100.2, includes_archived: true }),
];

const ITEM = {
  id: 'p1',
  name: 'Rice',
  unit: 'kg',
  quantity: 5,
  unit_cost_cents: 300,
  value_cents: 1500,
  estimated: false,
};

function listBuilder() {
  let after = false;
  const builder = {
    order: () => builder,
    limit: () => builder,
    gt: () => {
      after = true;
      return builder;
    },
    then: (resolve: (value: unknown) => void) =>
      resolve({ data: after ? [] : [ITEM], error: null }),
  };
  return builder;
}

async function show(params: Record<string, string> = {}) {
  render(await ReportsPage({ searchParams: Promise.resolve(params) }));
}

const seriesArgs = () => m.rpc.mock.calls.find(([name]) => name === 'stock_value_series')?.[1];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T04:00:00Z'));
  vi.clearAllMocks();
  m.getUser.mockResolvedValue({ data: { user: { id: 'v1' } } });
  m.movements.mockResolvedValue({ data: [{ id: 'm1' }], error: null });
  m.tier.mockResolvedValue('free');
  m.rpc.mockImplementation((name: string) =>
    name === 'stock_value_series' ? Promise.resolve({ data: SERIES, error: null }) : listBuilder()
  );
});
afterEach(() => vi.useRealTimers());

describe('reports page', () => {
  it('redirects a signed-out caller', async () => {
    m.getUser.mockResolvedValue({ data: { user: null } });
    await expect(show()).rejects.toThrow('redirect:/login');
  });

  it('shows an empty state until the first movement', async () => {
    m.movements.mockResolvedValue({ data: [], error: null });
    await show();
    expect(screen.getByText('No stock movements yet')).toBeInTheDocument();
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it('throws when the series cannot be read', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: 'no' } });
    await expect(show()).rejects.toThrow('Could not load the report');
  });

  it('gives Free 30 days, the figures and locks on the rest', async () => {
    await show({ period: '12m' });
    expect(seriesArgs()).toEqual({ p_from: '2026-11-25', p_to: '2026-12-24' });
    expect(m.rpc).not.toHaveBeenCalledWith('stock_list_as_at', expect.anything());
    expect(screen.getAllByText('S$15.00').length).toBeGreaterThan(0);
    expect(screen.getByText('+S$5.00')).toBeInTheDocument();
    expect(screen.getByText('S$2.51')).toBeInTheDocument();
    expect(screen.getByText('S$20.00')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '90 days' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '90 days and 12 months with Pro' })).toHaveAttribute(
      'href',
      '/dashboard/plan'
    );
    expect(screen.getByRole('link', { name: 'Stock list and CSV with Pro' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download CSV' })).not.toBeInTheDocument();
    expect(screen.getByText(/archived products/)).toBeInTheDocument();
    expect(screen.getByText(/Count your stock before using it/)).toBeInTheDocument();
  });

  it.each([
    ['90d', '2026-09-26'],
    ['12m', '2025-12-25'],
    ['nonsense', '2026-11-25'],
  ])('reads the %s period for Pro', async (period, from) => {
    m.tier.mockResolvedValue('pro');
    await show({ period });
    expect(seriesArgs()).toEqual({ p_from: from, p_to: '2026-12-24' });
    expect(screen.getByRole('link', { name: '90 days' })).toHaveAttribute(
      'href',
      '/dashboard/reports?period=90d'
    );
  });

  it('lists stock as at the chosen date and downloads it for Pro', async () => {
    m.tier.mockResolvedValue('pro');
    m.exportCsv.mockResolvedValue({ success: true, csv: 'csv' });
    await show({ asAt: '2026-12-01' });
    expect(m.rpc).toHaveBeenCalledWith('stock_list_as_at', { p_day: '2026-12-01' });
    expect(screen.getByRole('cell', { name: 'Rice' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(m.exportCsv).toHaveBeenCalledWith('2026-12-01');
    expect(m.downloadCsv).toHaveBeenCalledWith('stock-list-2026-12-01.csv', 'csv');
  });

  it('keeps the chosen stock list date when the period changes', async () => {
    m.tier.mockResolvedValue('pro');
    await show({ asAt: '2026-12-01' });
    expect(screen.getByRole('link', { name: '90 days' })).toHaveAttribute(
      'href',
      '/dashboard/reports?period=90d&asAt=2026-12-01'
    );
  });

  it('says which figures are estimates', async () => {
    m.rpc.mockResolvedValue({
      data: [
        day('2026-12-24', 1500, {
          estimated: true,
          waste_estimated: true,
          restock_estimated: true,
        }),
      ],
      error: null,
    });
    await show();
    expect(screen.getByText(/Dashed parts are estimates/)).toBeInTheDocument();
    expect(screen.getAllByText('Partly estimated')).toHaveLength(2);
  });

  it('throws when the stock list cannot be read', async () => {
    m.tier.mockResolvedValue('pro');
    const failed = {
      order: () => failed,
      limit: () => failed,
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: null, error: { message: 'no' } }),
    };
    m.rpc.mockImplementation((name: string) =>
      name === 'stock_value_series' ? Promise.resolve({ data: SERIES, error: null }) : failed
    );
    await expect(show()).rejects.toThrow('Could not load the report');
  });

  it('shows why a download failed', async () => {
    m.tier.mockResolvedValue('pro');
    m.exportCsv.mockResolvedValue({ success: false, error: 'Could not export the stock list' });
    await show();
    await userEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not export the stock list');
  });
});
