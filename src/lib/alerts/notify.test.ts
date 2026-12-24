import { afterEach, describe, expect, it, vi } from 'vitest';

import { merqoConfig, notifyVendor } from './notify';

const config = { baseUrl: 'https://merqo.test', secret: 's3cret' };

function respond(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('notifyVendor', () => {
  it('posts the message with a products button and the bearer secret', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const fetchMock = respond({ ok: true, sent: true });
    await notifyVendor(config, 'v1', 'hello');
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://merqo.test/api/merqo/notify-vendor');
    expect(init.headers.authorization).toBe('Bearer s3cret');
    expect(JSON.parse(init.body)).toEqual({
      vendor_id: 'v1',
      message: 'hello',
      button: { text: 'View products', url: 'https://stockkit.merqo.io/dashboard/products' },
    });
  });

  it.each([
    [{ ok: true, sent: true }, 'sent', null],
    [{ ok: true, sent: false, reason: 'not_linked' }, 'skipped', 'not_linked'],
    [{ ok: true, sent: false, reason: 'lookup_failed' }, 'pending', 'lookup_failed'],
    [{ ok: true, sent: false, reason: 'rejected' }, 'pending', 'rejected'],
    [{ ok: true, sent: false }, 'pending', 'not sent'],
    [{ ok: true }, 'pending', 'unexpected response'],
  ])('maps %j to %s', async (body, status, error) => {
    respond(body);
    expect(await notifyVendor(config, 'v1', 'm')).toEqual({ status, error });
  });

  it.each([201, 400, 401, 500])('retries on HTTP %i', async (status) => {
    respond({ ok: true, sent: true }, status);
    expect((await notifyVendor(config, 'v1', 'm')).status).toBe('pending');
  });

  it('retries on a network failure or timeout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timed out')));
    expect(await notifyVendor(config, 'v1', 'm')).toEqual({
      status: 'pending',
      error: 'timed out',
    });
  });

  it('is unconfigured without both merqo variables', () => {
    vi.stubEnv('MERQO_BASE_URL', 'https://merqo.test');
    vi.stubEnv('MERQO_CUSTOMER_SECRET', '');
    expect(merqoConfig()).toBeNull();
  });
});
