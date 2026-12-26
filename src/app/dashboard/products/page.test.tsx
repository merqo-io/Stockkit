import { beforeEach, describe, expect, it, vi } from 'vitest';

import Page from './page';

const m = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'v1' } } }) },
    from: m.from,
    rpc: m.rpc,
  }),
}));
vi.mock('@/lib/vendor-entitlement', () => ({ readVendorTier: async () => 'free' }));
vi.mock('./products-workspace', () => ({ ProductsWorkspace: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  m.rpc.mockResolvedValue({ data: 0, error: null });
  m.from.mockReturnValue({
    select: () => ({
      order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
    }),
  });
});

const render = () => Page({ searchParams: Promise.resolve({}) });

describe('products page', () => {
  it('applies QKit sales before reading products', async () => {
    await render();
    expect(m.rpc).toHaveBeenCalledWith('sync_my_qkit_sales');
    expect(m.rpc.mock.invocationCallOrder[0]).toBeLessThan(m.from.mock.invocationCallOrder[0] ?? 0);
  });

  it('still renders when applying QKit sales fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    m.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(render()).resolves.toBeTruthy();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
