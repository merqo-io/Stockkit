import { z } from 'zod';

import { PAGE_ROUTES } from '@/lib/constants/routes';

const NOTIFY_TIMEOUT_MS = 3000;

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

export async function notifyVendor(
  config: MerqoConfig,
  vendorId: string,
  message: string
): Promise<NotifyOutcome> {
  try {
    const res = await fetch(`${config.baseUrl}/api/merqo/notify-vendor`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.secret}`,
      },
      body: JSON.stringify({
        vendor_id: vendorId,
        message,
        button: { text: 'View products', url: productsUrl() },
      }),
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
    });
    if (res.status !== 200) return { status: 'pending', error: `http ${res.status}` };
    const parsed = responseSchema.safeParse(await res.json());
    if (!parsed.success) return { status: 'pending', error: 'unexpected response' };
    if (parsed.data.sent) return { status: 'sent', error: null };
    const reason = parsed.data.reason ?? 'not sent';
    return { status: reason === 'not_linked' ? 'skipped' : 'pending', error: reason };
  } catch (error) {
    return { status: 'pending', error: error instanceof Error ? error.message : String(error) };
  }
}
