import { after } from 'next/server';

import { sendStockAlerts } from '@/lib/alerts/send';
import { logger } from '@/lib/logger';

function logFailure(error: unknown) {
  logger.error({
    event: 'stock_alert_after_failed',
    error: error instanceof Error ? error.message : String(error),
  });
}

/**
 * Sends a vendor's pending alerts after the response. Never throws and never
 * delays the caller: the stock change has already committed.
 */
export function scheduleStockAlerts(vendorId: string): void {
  try {
    after(() => sendStockAlerts({ vendorId }).then(() => undefined, logFailure));
  } catch (error) {
    logFailure(error);
  }
}
