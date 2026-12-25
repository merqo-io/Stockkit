import { beforeEach, describe, expect, it, vi } from 'vitest';

import { recordStockMovement, saveProduct } from './actions';

const { afterMock, sendMock, rpcMock, fromMock } = vi.hoisted(() => ({
  afterMock: vi.fn(),
  sendMock: vi.fn(),
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('next/server', () => ({ after: afterMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/alerts/send', () => ({ sendStockAlerts: sendMock }));
vi.mock('@/lib/vendor-entitlement', () => ({ readVendorTier: vi.fn().mockResolvedValue('paid') }));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'v1' } } }) },
    rpc: rpcMock,
    from: fromMock,
  }),
  createServiceClient: vi.fn(),
}));

const PRODUCT_ID = '20000000-0000-4000-8000-000000000001';
const movement = { product_id: PRODUCT_ID, delta: -1, reason: 'waste' as const };
const edit = {
  id: PRODUCT_ID,
  name: 'Rice',
  unit: 'kg',
  unit_cost_cents: 100,
  on_hand: 3,
  low_stock_threshold: 1,
  is_active: false,
};

beforeEach(() => {
  afterMock.mockReset();
  sendMock.mockReset().mockRejectedValue(new Error('merqo down'));
  rpcMock.mockReset().mockResolvedValue({ data: { id: PRODUCT_ID }, error: null });
  fromMock.mockReset().mockReturnValue({
    update: () => ({
      eq: () => ({
        select: () => ({
          maybeSingle: () => Promise.resolve({ data: { id: PRODUCT_ID }, error: null }),
        }),
      }),
    }),
  });
});

describe('low-stock alerts after a stock change', () => {
  it('leaves the movement successful when sending fails', async () => {
    expect((await recordStockMovement(movement)).success).toBe(true);
    await expect(afterMock.mock.calls[0]?.[0]()).resolves.toBeUndefined();
    expect(sendMock).toHaveBeenCalledWith({ vendorId: 'v1' });
  });

  it('leaves the movement successful when it cannot be scheduled', async () => {
    afterMock.mockImplementation(() => {
      throw new Error('no request scope');
    });
    expect((await recordStockMovement(movement)).success).toBe(true);
  });

  it('schedules a send after a product edit', async () => {
    expect((await saveProduct(edit)).success).toBe(true);
    expect(afterMock).toHaveBeenCalledOnce();
  });

  it('schedules nothing when the movement is rejected', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: 'below zero' } });
    await recordStockMovement(movement);
    expect(afterMock).not.toHaveBeenCalled();
  });
});

describe('muting a product', () => {
  it.each([
    [true, { alerts_muted: true }],
    [false, { alerts_muted: false }],
    [undefined, {}],
  ])('writes alerts_muted %s only when the save carries it', async (muted, expected) => {
    const update = vi.fn().mockReturnValue({
      eq: () => ({
        select: () => ({
          maybeSingle: () => Promise.resolve({ data: { id: PRODUCT_ID }, error: null }),
        }),
      }),
    });
    fromMock.mockReturnValue({ update });

    expect((await saveProduct({ ...edit, alerts_muted: muted })).success).toBe(true);

    const row = update.mock.calls[0]?.[0] as Record<string, unknown>;
    expect('alerts_muted' in row).toBe(muted !== undefined);
    expect(row).toMatchObject(expected);
  });
});
