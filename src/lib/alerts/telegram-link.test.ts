import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getTelegramLinkStatus, mintTelegramDeepLink, unlinkTelegram } from './telegram-link';
import { sendTestMessage } from './test-message';

const mocks = vi.hoisted(() => ({ notify: vi.fn(), schema: vi.fn(), eq: vi.fn() }));
vi.mock('@/lib/alerts/notify', () => ({
  merqoConfig: () =>
    process.env.MERQO_BASE_URL ? { baseUrl: process.env.MERQO_BASE_URL, secret: 's' } : null,
  notifyVendor: mocks.notify,
}));
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: vi.fn(async () => ({ schema: mocks.schema })),
}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('MERQO_BASE_URL', 'https://merqo.test');
  vi.stubGlobal('fetch', fetchMock);
  mocks.schema.mockReturnValue({ from: () => ({ delete: () => ({ eq: mocks.eq }) }) });
  mocks.eq.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('getTelegramLinkStatus', () => {
  it.each([
    [true, 'linked'],
    [false, 'unlinked'],
  ])('reads linked: %s', async (linked, status) => {
    reply({ ok: true, linked });
    expect(await getTelegramLinkStatus('v1')).toBe(status);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://merqo.test/api/merqo/vendor-connect-status');
  });

  it.each([
    ['a 404', () => reply({}, 404)],
    ['an unexpected body', () => reply({ linked: true })],
    ['a network error', () => fetchMock.mockRejectedValue(new Error('down'))],
    ['no configuration', () => vi.stubEnv('MERQO_BASE_URL', '')],
  ])('is unknown on %s', async (_name, arrange) => {
    arrange();
    expect(await getTelegramLinkStatus('v1')).toBe('unknown');
  });
});

describe('connect and unlink', () => {
  it('asks merqo for a StockKit deep link, null on failure', async () => {
    reply({ token: 't', deep_link: 'https://t.me/bot?start=t' });
    expect(await mintTelegramDeepLink('v1')).toBe('https://t.me/bot?start=t');
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body as string)).toEqual({
      vendor_id: 'v1',
      kit_slug: 'stockkit',
    });
    reply({}, 500);
    expect(await mintTelegramDeepLink('v1')).toBeNull();
  });

  it('deletes only the given vendor link', async () => {
    expect(await unlinkTelegram('v1')).toBe(true);
    expect(mocks.schema).toHaveBeenCalledWith('merqo');
    expect(mocks.eq).toHaveBeenCalledWith('vendor_id', 'v1');
    mocks.eq.mockResolvedValue({ error: { message: 'denied' } });
    expect(await unlinkTelegram('v1')).toBe(false);
  });
});

describe('sendTestMessage', () => {
  it.each([
    ['sent', 'sent'],
    ['skipped', 'not_linked'],
    ['pending', 'failed'],
  ])('maps %s to %s', async (status, result) => {
    mocks.notify.mockResolvedValue({ status, error: null });
    expect(await sendTestMessage('v1')).toBe(result);
  });

  it('fails without merqo configuration', async () => {
    vi.stubEnv('MERQO_BASE_URL', '');
    expect(await sendTestMessage('v1')).toBe('failed');
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});
