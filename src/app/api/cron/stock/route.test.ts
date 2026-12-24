import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from './route';

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));
vi.mock('@/lib/alerts/send', () => ({ sendStockAlerts: sendMock }));

const call = (authorization?: string) =>
  GET(
    new NextRequest('https://stockkit.test/api/cron/stock', {
      headers: authorization ? { authorization } : {},
    })
  );

beforeEach(() => {
  sendMock.mockReset().mockResolvedValue({ vendors: 2 });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/cron/stock', () => {
  it('refuses every call while CRON_SECRET is unset', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await call('Bearer ')).status).toBe(401);
    expect(sendMock).not.toHaveBeenCalled();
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
});
