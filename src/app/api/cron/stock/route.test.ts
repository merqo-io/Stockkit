import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isQuietHours } from '@/lib/alerts/quiet-hours';

import vercel from '../../../../../vercel.json';
import { GET } from './route';

const { sendMock, applyMock } = vi.hoisted(() => ({ sendMock: vi.fn(), applyMock: vi.fn() }));
vi.mock('@/lib/alerts/send', () => ({ sendStockAlerts: sendMock }));
vi.mock('@/lib/qkit-sales/apply', () => ({ applyAllQkitSales: applyMock }));

const call = (authorization?: string) =>
  GET(
    new NextRequest('https://stockkit.test/api/cron/stock', {
      headers: authorization ? { authorization } : {},
    })
  );

beforeEach(() => {
  sendMock.mockReset().mockResolvedValue({ vendors: 2 });
  applyMock.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/cron/stock', () => {
  it('refuses every call while CRON_SECRET is unset', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await call('Bearer ')).status).toBe(401);
    expect(sendMock).not.toHaveBeenCalled();
    expect(applyMock).not.toHaveBeenCalled();
  });

  it.each([undefined, 'Bearer wrong', 'right'])('refuses %s', async (header) => {
    vi.stubEnv('CRON_SECRET', 'right');
    expect((await call(header)).status).toBe(401);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('sends for the right token', async () => {
    vi.stubEnv('CRON_SECRET', 'right');
    const res = await call('Bearer right');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ vendors: 2 });
  });

  it('applies QKit sales before sending alerts', async () => {
    vi.stubEnv('CRON_SECRET', 'right');
    await call('Bearer right');
    expect(applyMock.mock.invocationCallOrder[0]).toBeLessThan(
      sendMock.mock.invocationCallOrder[0] ?? 0
    );
  });
});

describe('the cron schedule', () => {
  it('is daily, in an hour that is never quiet', () => {
    expect(vercel.crons).toEqual([{ path: '/api/cron/stock', schedule: '0 0 * * *' }]);
    // Hobby fires at any point inside the scheduled UTC hour.
    for (const time of ['00:00', '00:59']) {
      expect(isQuietHours(new Date(`2026-12-24T${time}:00Z`))).toBe(false);
    }
  });
});
