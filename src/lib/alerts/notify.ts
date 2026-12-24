import { randomInt } from 'node:crypto';

import { z } from 'zod';

import { PAGE_ROUTES } from '@/lib/constants/routes';

// merqo waits up to 5 s for Telegram, on top of its own checks and a cold start.
// Giving up sooner would send again a message that still arrives.
export const NOTIFY_TIMEOUT_MS = 8000;

// merqo only accepts https buttons on merqo.io hosts, so a local or preview
// origin cannot be used here.
function productsUrl(): string {
  const host =
    process.env.VERCEL_ENV === 'production' ? 'stockkit.merqo.io' : 'stockkit-staging.merqo.io';
  return `https://${host}${PAGE_ROUTES.PRODUCTS}`;
}

const responseSchema = z.object({
  sent: z.boolean(),
  reason: z.string().optional(),
});

export type MerqoConfig = { baseUrl: string; secret: string };

export function merqoConfig(): MerqoConfig | null {
  const baseUrl = process.env.MERQO_BASE_URL;
  const secret = process.env.MERQO_CUSTOMER_SECRET;
  return baseUrl && secret ? { baseUrl, secret } : null;
}

/** The status to hand to finish_stock_alert; `pending` means try again. */
export type NotifyOutcome = { status: 'sent' | 'skipped' | 'pending'; error: string | null };

type Attempt = NotifyOutcome & { transient: boolean };

async function post(config: MerqoConfig, body: string): Promise<Attempt> {
  try {
    const res = await fetch(`${config.baseUrl}/api/merqo/notify-vendor`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.secret}`,
      },
      body,
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
    });
    if (res.status !== 200) {
      const transient = res.status === 429 || res.status >= 500;
      return { status: 'pending', error: `http ${res.status}`, transient };
    }
    const parsed = responseSchema.safeParse(await res.json());
    if (!parsed.success) {
      return { status: 'pending', error: 'unexpected response', transient: false };
    }
    if (parsed.data.sent) return { status: 'sent', error: null, transient: false };
    const reason = parsed.data.reason ?? 'not sent';
    const status = reason === 'not_linked' ? 'skipped' : 'pending';
    return { status, error: reason, transient: false };
  } catch (error) {
    // A body that is not JSON is an answer. After our own timeout the message may
    // still arrive, so only a later claim sends it again.
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    const transient = !timedOut && !(error instanceof SyntaxError);
    const message = error instanceof Error ? error.message : String(error);
    return { status: 'pending', error: message, transient };
  }
}

/**
 * Sends one message. A network error, 429 or 5xx is tried once more here,
 * because the next scheduled run may be a day away.
 */
export async function notifyVendor(
  config: MerqoConfig,
  vendorId: string,
  message: string
): Promise<NotifyOutcome> {
  const body = JSON.stringify({
    vendor_id: vendorId,
    message,
    button: { text: 'View products', url: productsUrl() },
  });
  let attempt = await post(config, body);
  if (attempt.transient) {
    await new Promise((resolve) => setTimeout(resolve, randomInt(250, 750)));
    attempt = await post(config, body);
  }
  return { status: attempt.status, error: attempt.error };
}
