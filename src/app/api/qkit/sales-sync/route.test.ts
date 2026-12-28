import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { maxDuration, POST } from './route';

const m = vi.hoisted(() => ({
  after: vi.fn(),
  limits: vi.fn(),
  apply: vi.fn(),
  send: vi.fn(),
  log: vi.fn(),
}));
vi.mock('next/server', async (orig) => ({
  ...(await orig<typeof import('next/server')>()),
  after: m.after,
}));
vi.mock('@/lib/rate-limit', async (orig) => ({
  ...(await orig<typeof import('@/lib/rate-limit')>()),
  checkLimits: m.limits,
}));
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: vi.fn() }));
vi.mock('@/lib/qkit-sales/apply', () => ({ applyVendorQkitSales: m.apply }));
vi.mock('@/lib/alerts/send', () => ({ sendStockAlerts: m.send }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: m.log } }));

const VENDOR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const call = ({
  authorization = 'Bearer right' as string | null,
  body = JSON.stringify({ vendor_id: VENDOR }),
  ip = '203.0.113.1' as string | null,
} = {}) =>
  POST(
    new NextRequest('https://stockkit.test/api/qkit/sales-sync', {
      method: 'POST',
      headers: {
        ...(authorization ? { authorization } : {}),
        ...(ip ? { 'x-real-ip': ip } : {}),
      },
      body,
    })
  );
const runAfter = () => m.after.mock.calls[0][0]() as Promise<void>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('STOCKKIT_SYNC_SECRET', 'right');
  m.limits.mockResolvedValue('allowed');
  m.apply.mockResolvedValue(true);
  m.send.mockResolvedValue({ vendors: 1 });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/qkit/sales-sync', () => {
  it('refuses every call while the secret is unset', async () => {
    vi.stubEnv('STOCKKIT_SYNC_SECRET', '');
    expect((await call({ authorization: 'Bearer ' })).status).toBe(401);
    expect(m.after).not.toHaveBeenCalled();
  });

  it.each([null, 'Bearer wrong', 'right'])('refuses %s before reading the body', async (header) => {
    expect((await call({ authorization: header, body: 'not json' })).status).toBe(401);
    expect(m.after).not.toHaveBeenCalled();
  });

  it.each(['not json', '{}', JSON.stringify({ vendor_id: 'x' })])(
    'rejects the body %s',
    async (body) => {
      expect((await call({ body })).status).toBe(400);
      expect(m.after).not.toHaveBeenCalled();
    }
  );

  it('limits failed auth by IP', async () => {
    m.limits.mockResolvedValue('limited');
    const res = await call({ authorization: 'Bearer wrong' });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(m.after).not.toHaveBeenCalled();
  });

  it('never counts or limits a valid bearer, even with the bucket full', async () => {
    m.limits.mockResolvedValue('limited');
    expect((await call()).status).toBe(202);
    expect(m.limits).not.toHaveBeenCalled();
  });

  it('still refuses without an IP, and when the limiter fails', async () => {
    expect((await call({ authorization: null, ip: null })).status).toBe(401);
    expect(m.limits).not.toHaveBeenCalled();
    m.limits.mockResolvedValue('error');
    expect((await call({ authorization: null })).status).toBe(401);
  });

  it('answers first, then applies the sales and sends the alerts', async () => {
    expect((await call()).status).toBe(202);
    expect(m.apply).not.toHaveBeenCalled();
    await runAfter();
    expect(m.apply).toHaveBeenCalledWith(VENDOR);
    expect(m.send).toHaveBeenCalledWith({ vendorId: VENDOR });
    expect(m.apply.mock.invocationCallOrder[0]).toBeLessThan(m.send.mock.invocationCallOrder[0]);
    expect(maxDuration).toBeGreaterThanOrEqual(30);
  });

  it('sends nothing for a vendor with sales off', async () => {
    m.apply.mockResolvedValue(false);
    await call();
    await runAfter();
    expect(m.send).not.toHaveBeenCalled();
  });

  it('logs a failed apply without throwing', async () => {
    m.apply.mockRejectedValue(new Error('sales setting read failed'));
    await call();
    await expect(runAfter()).resolves.toBeUndefined();
    expect(m.log).toHaveBeenCalledWith({
      event: 'qkit_sales_sync_failed',
      step: 'apply',
      error: 'sales setting read failed',
    });
    expect(m.send).not.toHaveBeenCalled();
  });

  it('logs a failed send without throwing', async () => {
    m.send.mockRejectedValue('down');
    await call();
    await expect(runAfter()).resolves.toBeUndefined();
    expect(m.log).toHaveBeenCalledWith({
      event: 'qkit_sales_sync_failed',
      step: 'alerts',
      error: 'down',
    });
  });
});
