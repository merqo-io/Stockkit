import type { createServerClient } from '@/lib/supabase/server';

import type { AlertSettings } from './alerts-section';

/** Both tables are owner-readable through RLS. Null when either read fails. */
export async function readAlertSettings(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  vendorId: string
): Promise<AlertSettings | null> {
  const [settings, lastSent] = await Promise.all([
    supabase
      .from('vendor_alert_settings')
      .select('telegram_enabled')
      .eq('vendor_id', vendorId)
      .maybeSingle(),
    supabase
      .from('stock_alerts')
      .select('sent_at')
      .eq('vendor_id', vendorId)
      .eq('status', 'sent')
      .order('sent_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const error = settings.error ?? lastSent.error;
  if (error) {
    console.error('readAlertSettings failed', error.message);
    return null;
  }
  return {
    enabled: settings.data?.telegram_enabled ?? false,
    lastSentAt: lastSent.data?.sent_at ?? null,
  };
}
