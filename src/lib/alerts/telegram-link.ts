import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { merqoConfig } from '@/lib/alerts/notify';
import { logger } from '@/lib/logger';
import { createServiceClient } from '@/lib/supabase/server';

const TIMEOUT_MS = 5000;

const statusSchema = z.object({ ok: z.literal(true), linked: z.boolean() });
const tokenSchema = z.object({ deep_link: z.url() });

export type LinkStatus = 'linked' | 'unlinked' | 'unknown';

async function callMerqo(route: string, body: Record<string, string>): Promise<unknown> {
  const config = merqoConfig();
  if (!config) throw new Error('merqo is not configured');
  const res = await fetch(`${config.baseUrl}/api/merqo/${route}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.secret}`,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`http ${res.status}`);
  return res.json();
}

function logFailure(event: string, error: unknown) {
  logger.warn({ event, error: error instanceof Error ? error.message : String(error) });
}

/** Anything short of a clear answer is `unknown`, never "connected". */
export async function getTelegramLinkStatus(vendorId: string): Promise<LinkStatus> {
  try {
    const json = await callMerqo('vendor-connect-status', { vendor_id: vendorId });
    return statusSchema.parse(json).linked ? 'linked' : 'unlinked';
  } catch (error) {
    logFailure('telegram_link_status_failed', error);
    return 'unknown';
  }
}

/** A single-use Telegram deep link from merqo, or null when it cannot be made. */
export async function mintTelegramDeepLink(vendorId: string): Promise<string | null> {
  try {
    const json = await callMerqo('vendor-connect-token', {
      vendor_id: vendorId,
      kit_slug: 'stockkit',
    });
    return tokenSchema.parse(json).deep_link;
  } catch (error) {
    logFailure('telegram_connect_token_failed', error);
    return null;
  }
}

type MerqoTelegramSchema = {
  merqo: {
    Tables: {
      vendor_telegram: {
        Row: { vendor_id: string };
        Insert: { vendor_id: string };
        Update: { vendor_id?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
};

/**
 * Removes the vendor's chat link, which every merqo kit shares. merqo grants
 * vendors no write on the table and has no unlink route for kits, so this does
 * what merqo's own profile page does. Only pass the signed-in vendor's id: the
 * service client bypasses RLS.
 */
export async function unlinkTelegram(vendorId: string): Promise<boolean> {
  const service = await createServiceClient();
  const merqo = service as unknown as SupabaseClient<MerqoTelegramSchema>;
  const { error } = await merqo
    .schema('merqo')
    .from('vendor_telegram')
    .delete()
    .eq('vendor_id', vendorId);
  if (error) logFailure('telegram_unlink_failed', error.message);
  return !error;
}
