import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { maxDuration } from '@/app/api/cron/stock/route';
import { SALES_BUDGET_MS } from '@/lib/qkit-sales/apply';
import { NOTIFY_TIMEOUT_MS } from './notify';
import { DRAIN_BUDGET_MS, sendStockAlerts } from './send';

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
  queue(claimed);
});

/** Each claim takes the next batch; the queue is empty after the last one. */
function queue(...batches: unknown[][]) {
  rpcMock.mockReset().mockImplementation((name: string) =>
    Promise.resolve({
      data: name === 'claim_stock_alerts' ? (batches.shift() ?? []) : null,
      error: null,
    })
  );
}

const claims = () => rpcMock.mock.calls.filter(([name]) => name === 'claim_stock_alerts').length;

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

  it('drains every batch when no vendor is given', async () => {
    const other = { vendor: 'v2', items: [{ id: 'b1', level: 'low', name: 'Salt' }] };
    queue(claimed, [{ vendor: 'v3', items: [] }], [other]);
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ ok: true, sent: true })));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sendStockAlerts({ now: daytime })).toEqual({ vendors: 2 });
    expect(claims()).toBe(4);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('claims once for a single vendor', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ok: true, sent: true })));
    await sendStockAlerts({ vendorId: 'v1', now: daytime });
    expect(claims()).toBe(1);
  });

  it('starts no new batch once the time budget is spent', async () => {
    queue(claimed, claimed);
    const clock = vi.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValue(DRAIN_BUDGET_MS);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ok: true, sent: true })));
    await sendStockAlerts({ now: daytime });
    expect(claims()).toBe(1);
    clock.mockRestore();
  });

  it('leaves room for the slowest last batch inside the cron maxDuration', () => {
    // Two timed-out attempts and the longest pause between them.
    const worstBatchMs = 2 * NOTIFY_TIMEOUT_MS + 750;
    // QKit sales are applied first, out of the same request.
    expect(SALES_BUDGET_MS + DRAIN_BUDGET_MS + worstBatchMs).toBeLessThan(maxDuration * 1000);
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
