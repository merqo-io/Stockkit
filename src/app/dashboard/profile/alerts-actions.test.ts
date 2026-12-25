import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  connectTelegram,
  disconnectTelegram,
  sendTestAlert,
  setStockAlerts,
} from './alerts-actions';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  limits: vi.fn(),
  schedule: vi.fn(),
  test: vi.fn(),
  mint: vi.fn(),
  unlink: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc })),
}));
vi.mock('@/lib/rate-limit', async (orig) => ({
  ...(await orig<typeof import('@/lib/rate-limit')>()),
  checkLimits: mocks.limits,
}));
vi.mock('@/lib/alerts/schedule', () => ({ scheduleStockAlerts: mocks.schedule }));
vi.mock('@/lib/alerts/test-message', () => ({ sendTestMessage: mocks.test }));
vi.mock('@/lib/alerts/telegram-link', () => ({
  mintTelegramDeepLink: mocks.mint,
  unlinkTelegram: mocks.unlink,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'vendor-a' } } });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.limits.mockResolvedValue('allowed');
  mocks.test.mockResolvedValue('sent');
  mocks.mint.mockResolvedValue('https://t.me/merqo_bot?start=abc');
  mocks.unlink.mockResolvedValue(true);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('setStockAlerts', () => {
  it('turns alerts on through the RPC and sends the queued summary', async () => {
    expect(await setStockAlerts(true)).toEqual({ success: true });
    expect(mocks.rpc).toHaveBeenCalledWith('set_stock_alerts', { p_enabled: true });
    expect(mocks.schedule).toHaveBeenCalledWith('vendor-a');
  });

  it('sends nothing when turning alerts off', async () => {
    expect(await setStockAlerts(false)).toEqual({ success: true });
    expect(mocks.schedule).not.toHaveBeenCalled();
  });

  it('reports a failed write and sends nothing', async () => {
    mocks.rpc.mockResolvedValue({ error: { message: 'boom' } });
    expect((await setStockAlerts(true)).success).toBe(false);
    expect(mocks.schedule).not.toHaveBeenCalled();
  });

  it('rejects a non-boolean and a signed-out caller', async () => {
    expect((await setStockAlerts('yes' as unknown as boolean)).success).toBe(false);
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect((await setStockAlerts(true)).success).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe('Telegram actions', () => {
  it('returns the test result for the signed-in vendor', async () => {
    expect(await sendTestAlert()).toEqual({ success: true, result: 'sent' });
    expect(mocks.test).toHaveBeenCalledWith('vendor-a');
  });

  it.each(['limited', 'error'])('fails closed when the limiter says %s', async (outcome) => {
    mocks.limits.mockResolvedValue(outcome);
    expect((await sendTestAlert()).success).toBe(false);
    expect((await connectTelegram()).success).toBe(false);
    expect(mocks.test).not.toHaveBeenCalled();
    expect(mocks.mint).not.toHaveBeenCalled();
  });

  it('returns a link with its QR code, or a failure', async () => {
    const connected = await connectTelegram();
    expect(connected).toMatchObject({
      success: true,
      deepLink: 'https://t.me/merqo_bot?start=abc',
    });
    mocks.mint.mockResolvedValue(null);
    expect((await connectTelegram()).success).toBe(false);
  });

  it('unlinks only the signed-in vendor and reports a failure', async () => {
    expect(await disconnectTelegram()).toEqual({ success: true });
    expect(mocks.unlink).toHaveBeenCalledWith('vendor-a');
    mocks.unlink.mockResolvedValue(false);
    expect((await disconnectTelegram()).success).toBe(false);
  });

  it('refuses a signed-out caller', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    for (const result of [
      await sendTestAlert(),
      await connectTelegram(),
      await disconnectTelegram(),
    ]) {
      expect(result.success).toBe(false);
    }
    expect(mocks.unlink).not.toHaveBeenCalled();
  });
});
