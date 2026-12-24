import { z } from 'zod';

import { buildAlertMessage } from '@/lib/alerts/message';
import { merqoConfig, notifyVendor, type MerqoConfig } from '@/lib/alerts/notify';
import { isQuietHours } from '@/lib/alerts/quiet-hours';
import { logger } from '@/lib/logger';
import { createServiceClient } from '@/lib/supabase/server';

// Vendors per run, sent in parallel so one run stays within the merqo timeout.
const CLAIM_LIMIT = 50;
// No new batch starts after this. The last one can take two merqo timeouts and
// must still finish inside the cron route's maxDuration.
export const DRAIN_BUDGET_MS = 35_000;

const claimedSchema = z.array(
  z.object({ id: z.string(), level: z.enum(['low', 'out']), name: z.string() })
);

type ServiceClient = Awaited<ReturnType<typeof createServiceClient>>;

async function sendToVendor(
  supabase: ServiceClient,
  config: MerqoConfig,
  vendorId: string,
  rawItems: unknown
): Promise<void> {
  const items = claimedSchema.parse(rawItems);
  if (items.length === 0) return;
  const outcome = await notifyVendor(config, vendorId, buildAlertMessage(items));
  if (outcome.status === 'pending') {
    logger.warn({ event: 'stock_alert_retry', vendorId, error: outcome.error });
  }
  await Promise.all(
    items.map(async ({ id }) => {
      const { error } = await supabase.rpc('finish_stock_alert', {
        p_id: id,
        p_status: outcome.status,
        p_error: outcome.error,
      });
      // The row stays 'sending' and is claimed again after ten minutes.
      if (error) logger.error({ event: 'stock_alert_finish_failed', id, error: error.message });
    })
  );
}

/**
 * Claims due alerts and sends one message per vendor. For one vendor that is a
 * single claim; without a vendor it claims batch after batch until nothing is
 * due or the time budget is spent. Claims nothing during quiet hours, or without
 * merqo configured, so no attempt is used up.
 */
export async function sendStockAlerts(
  options: { vendorId?: string; now?: Date } = {}
): Promise<{ vendors: number }> {
  if (isQuietHours(options.now ?? new Date())) return { vendors: 0 };
  const config = merqoConfig();
  if (!config) return { vendors: 0 };

  const supabase = await createServiceClient();
  const startedAt = Date.now();
  let vendors = 0;
  for (;;) {
    const { data, error } = await supabase.rpc('claim_stock_alerts', {
      p_limit: CLAIM_LIMIT,
      p_vendor: options.vendorId ?? null,
    });
    if (error) throw new Error(`claim_stock_alerts failed: ${error.message}`);

    const claimed = data ?? [];
    const results = await Promise.allSettled(
      claimed.map((row) => sendToVendor(supabase, config, row.vendor, row.items))
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        logger.error({ event: 'stock_alert_send_failed', error: String(result.reason) });
      }
    }
    vendors += claimed.filter((row) => Array.isArray(row.items) && row.items.length > 0).length;
    if (options.vendorId || claimed.length === 0 || Date.now() - startedAt >= DRAIN_BUDGET_MS) {
      return { vendors };
    }
  }
}
