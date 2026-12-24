import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sendStockAlerts } from './send';

const { rpcMock, serviceMock } = vi.hoisted(() => ({ rpcMock: vi.fn(), serviceMock: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: serviceMock }));

const daytime = new Date('2026-12-24T12:00:00+08:00');
const claimed = [
  {
    vendor: 'v1',
    items: [
      { id: 'a1', level: 'out', name: 'Rice' },
      { id: 'a2', level: 'low', name: 'Sugar' },
    ],
  },
];

beforeEach(() => {
  vi.stubEnv('MERQO_BASE_URL', 'https://merqo.test');
  vi.stubEnv('MERQO_CUSTOMER_SECRET', 's3cret');
  serviceMock.mockReset().mockResolvedValue({ rpc: rpcMock });
  rpcMock
    .mockReset()
    .mockImplementation((name: string) =>
      Promise.resolve({ data: name === 'claim_stock_alerts' ? claimed : null, error: null })
    );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('sendStockAlerts', () => {
  it('claims nothing during quiet hours', async () => {
    const now = new Date('2026-12-24T23:00:00+08:00');
    expect(await sendStockAlerts({ now })).toEqual({ vendors: 0 });
    expect(serviceMock).not.toHaveBeenCalled();
  });

  it('claims nothing when merqo is not configured', async () => {
    vi.stubEnv('MERQO_CUSTOMER_SECRET', '');
    await sendStockAlerts({ now: daytime });
    expect(serviceMock).not.toHaveBeenCalled();
  });

  it('sends one message per vendor and finishes every claimed row', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true, sent: true }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sendStockAlerts({ vendorId: 'v1', now: daytime })).toEqual({ vendors: 1 });
    expect(rpcMock).toHaveBeenCalledWith('claim_stock_alerts', { p_limit: 50, p_vendor: 'v1' });
    expect(fetchMock).toHaveBeenCalledOnce();
    for (const id of ['a1', 'a2']) {
      expect(rpcMock).toHaveBeenCalledWith('finish_stock_alert', {
        p_id: id,
        p_status: 'sent',
        p_error: null,
      });
    }
  });

  it('returns rows for retry when merqo cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await sendStockAlerts({ now: daytime });
    expect(rpcMock).toHaveBeenCalledWith('finish_stock_alert', {
      p_id: 'a1',
      p_status: 'pending',
      p_error: 'offline',
    });
  });

  it('throws when the claim fails', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: 'no function' } });
    await expect(sendStockAlerts({ now: daytime })).rejects.toThrow('no function');
  });
});
