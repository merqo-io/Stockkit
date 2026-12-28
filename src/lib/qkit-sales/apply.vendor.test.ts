import { beforeEach, describe, expect, it, vi } from 'vitest';

import { applyVendorQkitSales } from './apply';

const m = vi.hoisted(() => ({ settings: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ abortSignal: () => ({ maybeSingle: m.settings }) }),
      }),
    }),
    rpc: (...args: unknown[]) => ({ abortSignal: () => m.rpc(...args) }),
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  m.settings.mockResolvedValue({ data: { enabled: true }, error: null });
  m.rpc.mockResolvedValue({ data: 0, error: null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('applyVendorQkitSales', () => {
  it('applies the orders of a vendor with sales on', async () => {
    expect(await applyVendorQkitSales('v1')).toBe(true);
    expect(m.rpc).toHaveBeenCalledWith('apply_qkit_sales', { p_vendor: 'v1', p_limit: 200 });
  });

  it.each([null, { enabled: false }])('stops after one read for %o', async (data) => {
    m.settings.mockResolvedValue({ data, error: null });
    expect(await applyVendorQkitSales('v1')).toBe(false);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it('throws when the setting cannot be read', async () => {
    m.settings.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(applyVendorQkitSales('v1')).rejects.toThrow('sales setting read failed');
  });

  it.each([
    ['returns an error', () => m.rpc.mockResolvedValue({ data: null, error: { message: 'x' } })],
    ['throws', () => m.rpc.mockRejectedValue(new Error('x'))],
  ])('leaves a failed apply to a later run when it %s', async (_name, arrange) => {
    arrange();
    expect(await applyVendorQkitSales('v1')).toBe(true);
    expect(console.error).toHaveBeenCalled();
  });
});
