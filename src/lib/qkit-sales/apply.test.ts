import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyAllQkitSales, SALES_BATCH, SALES_BUDGET_MS } from './apply';

const { rpcMock, pages } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  pages: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => {
    let after: string | null = null;
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: () => query,
      gt: (_column: string, value: string) => {
        after = value;
        return query;
      },
      abortSignal: () => pages(after),
    };
    return Promise.resolve({
      from: () => {
        after = null;
        return query;
      },
      rpc: (...args: unknown[]) => ({ abortSignal: () => rpcMock(...args) }),
    });
  },
}));

const vendors = (...ids: string[]) =>
  pages.mockImplementation((after: string | null) =>
    Promise.resolve({
      data: ids.filter((id) => after === null || id > after).map((id) => ({ vendor_id: id })),
      error: null,
    })
  );
const inOrder = (ids: string[]) => ids;
const applied = () => rpcMock.mock.calls.map(([, args]) => args.p_vendor);

beforeEach(() => {
  rpcMock.mockReset().mockResolvedValue({ data: 0, error: null });
  pages.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('applyAllQkitSales', () => {
  it('applies each enabled vendor once', async () => {
    vendors('a', 'b');
    await applyAllQkitSales(inOrder);
    expect(rpcMock).toHaveBeenCalledWith('apply_qkit_sales', {
      p_vendor: 'a',
      p_limit: SALES_BATCH,
    });
    expect(applied()).toEqual(['a', 'b']);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('repeats a vendor while its batch comes back full', async () => {
    vendors('a', 'b');
    rpcMock.mockResolvedValueOnce({ data: SALES_BATCH, error: null });
    await applyAllQkitSales(inOrder);
    expect(applied()).toEqual(['a', 'a', 'b']);
  });

  it('logs one vendor’s failure and carries on', async () => {
    vendors('a', 'b');
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    await applyAllQkitSales(inOrder);
    expect(applied()).toEqual(['a', 'b']);
    expect(console.error).toHaveBeenCalledWith('qkit sales: apply failed', 'a', 'boom');
  });

  it('stops when the time budget is spent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vendors('a', 'b');
    rpcMock.mockImplementation(() => {
      vi.setSystemTime(Date.now() + SALES_BUDGET_MS);
      return Promise.resolve({ data: SALES_BATCH, error: null });
    });
    await applyAllQkitSales(inOrder);
    expect(applied()).toEqual(['a']);
  });

  it('reaches the vendors one run missed when the next takes another order', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vendors('a', 'b');
    rpcMock.mockImplementation(() => {
      vi.setSystemTime(Date.now() + SALES_BUDGET_MS);
      return Promise.resolve({ data: 0, error: null });
    });
    await applyAllQkitSales(inOrder);
    expect(applied()).toEqual(['a']);
    rpcMock.mockClear();
    await applyAllQkitSales((ids) => [...ids].reverse());
    expect(applied()).toEqual(['b']);
  });

  it('shuffles the vendors by default, leaving none out', async () => {
    vendors('a', 'b', 'c');
    await applyAllQkitSales();
    expect(applied().sort()).toEqual(['a', 'b', 'c']);
  });

  it.each([
    ['returns an error', () => Promise.resolve({ data: null, error: { message: 'boom' } })],
    ['throws', () => Promise.reject(new Error('boom'))],
  ])('logs and applies nothing when the vendor list %s', async (_name, list) => {
    pages.mockImplementation(list);
    await expect(applyAllQkitSales(inOrder)).resolves.toBeUndefined();
    expect(rpcMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });
});
