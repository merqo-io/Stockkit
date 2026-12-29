import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportStockListCsv } from './actions';

const m = vi.hoisted(() => ({ getUser: vi.fn(), tier: vi.fn(), read: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({ auth: { getUser: m.getUser } }),
}));
vi.mock('@/lib/vendor-entitlement', () => ({ readVendorTier: m.tier }));
vi.mock('@/lib/reports/stock-list', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/reports/stock-list')>()),
  readStockList: m.read,
}));

beforeEach(() => {
  vi.clearAllMocks();
  m.getUser.mockResolvedValue({ data: { user: { id: 'v1' } } });
  m.tier.mockResolvedValue('pro');
  m.read.mockResolvedValue({ data: [], error: null });
});

describe('exportStockListCsv', () => {
  it('rejects a bad date without reading', async () => {
    expect(await exportStockListCsv('2026-13-01')).toMatchObject({ success: false });
    expect(m.read).not.toHaveBeenCalled();
  });

  it('rejects a signed-out caller', async () => {
    m.getUser.mockResolvedValue({ data: { user: null } });
    expect(await exportStockListCsv('2026-12-01')).toEqual({
      success: false,
      error: 'Not authenticated',
    });
  });

  it.each(['free', null])('refuses the CSV when the tier is %s', async (tier) => {
    m.tier.mockResolvedValue(tier);
    expect(await exportStockListCsv('2026-12-01')).toMatchObject({ success: false });
    expect(m.read).not.toHaveBeenCalled();
  });

  it('reports a failed read', async () => {
    m.read.mockResolvedValue({ data: null, error: { message: 'no' } });
    expect(await exportStockListCsv('2026-12-01')).toMatchObject({ success: false });
  });

  it('returns the CSV to a Pro vendor', async () => {
    expect(await exportStockListCsv('2026-12-01')).toEqual({
      success: true,
      csv: 'product,unit,quantity,unit cost (S$),value (S$),estimated',
    });
  });
});
