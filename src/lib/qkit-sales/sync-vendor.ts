import { sendStockAlerts } from '@/lib/alerts/send';
import { logger } from '@/lib/logger';
import { applyVendorQkitSales } from '@/lib/qkit-sales/apply';

function logFailure(step: 'apply' | 'alerts', error: unknown) {
  logger.error({
    event: 'qkit_sales_sync_failed',
    step,
    error: error instanceof Error ? error.message : String(error),
  });
}

/**
 * Applies a vendor's completed orders, then sends the low-stock alerts that
 * caused. Never throws; the daily cron picks up whatever fails here.
 */
export async function syncVendorSales(vendorId: string): Promise<void> {
  try {
    if (!(await applyVendorQkitSales(vendorId))) return;
  } catch (error) {
    logFailure('apply', error);
    return;
  }
  try {
    await sendStockAlerts({ vendorId });
  } catch (error) {
    logFailure('alerts', error);
  }
}
