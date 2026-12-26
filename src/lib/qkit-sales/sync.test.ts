import { afterEach, describe, expect, it, vi } from 'vitest';

import { syncMyQkitSales } from './sync';

const client = (rpc: () => Promise<unknown>) =>
  ({ rpc }) as unknown as Parameters<typeof syncMyQkitSales>[0];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('syncMyQkitSales', () => {
  it('calls the vendor RPC and logs nothing on success', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await syncMyQkitSales(client(rpc));
    expect(rpc).toHaveBeenCalledWith('sync_my_qkit_sales');
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ['an error result', () => Promise.resolve({ error: { message: 'boom' } })],
    ['a rejection', () => Promise.reject(new Error('boom'))],
  ])('logs %s without throwing', async (_name, rpc) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(syncMyQkitSales(client(rpc))).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
});
