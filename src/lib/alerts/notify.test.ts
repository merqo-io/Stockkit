import { afterEach, describe, expect, it, vi } from 'vitest';

import { merqoConfig, notifyVendor } from './notify';

const config = { baseUrl: 'https://merqo.test', secret: 's3cret' };

function respond(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function respondInTurn(...responses: Response[]) {
  const fetchMock = vi.fn();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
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

  it.each([429, 500, 503])('tries once more on HTTP %i', async (status) => {
    const fetchMock = respondInTurn(
      new Response('', { status }),
      Response.json({ ok: true, sent: true })
    );
    expect((await notifyVendor(config, 'v1', 'm')).status).toBe('sent');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([new Error('offline'), new DOMException('timed out', 'TimeoutError')])(
    'gives up after one retry on %s',
    async (failure) => {
      const fetchMock = vi.fn().mockRejectedValue(failure);
      vi.stubGlobal('fetch', fetchMock);
      expect(await notifyVendor(config, 'v1', 'm')).toEqual({
        status: 'pending',
        error: failure.message,
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    }
  );

  it.each([201, 400, 401])('does not retry HTTP %i within the run', async (status) => {
    const fetchMock = respond({ ok: true, sent: true }, status);
    expect((await notifyVendor(config, 'v1', 'm')).status).toBe('pending');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each(['lookup_failed', 'rejected', 'not_linked'])(
    'does not retry sent:false with %s',
    async (reason) => {
      const fetchMock = respond({ ok: true, sent: false, reason });
      await notifyVendor(config, 'v1', 'm');
      expect(fetchMock).toHaveBeenCalledOnce();
    }
  );

  it('is unconfigured without both merqo variables', () => {
    vi.stubEnv('MERQO_BASE_URL', 'https://merqo.test');
    vi.stubEnv('MERQO_CUSTOMER_SECRET', '');
    expect(merqoConfig()).toBeNull();
  });
});
