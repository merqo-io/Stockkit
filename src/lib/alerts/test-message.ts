import { merqoConfig, notifyVendor } from '@/lib/alerts/notify';
import { logger } from '@/lib/logger';

export type TestMessageResult = 'sent' | 'not_linked' | 'failed';

const TEST_MESSAGE = 'StockKit test message. Low-stock alerts will arrive in this chat.';

/** Sent straight away, quiet hours included, because the vendor asked for it. */
export async function sendTestMessage(vendorId: string): Promise<TestMessageResult> {
  const config = merqoConfig();
  if (!config) return 'failed';
  const outcome = await notifyVendor(config, vendorId, TEST_MESSAGE);
  if (outcome.status === 'sent') return 'sent';
  if (outcome.status === 'skipped') return 'not_linked';
  logger.warn({ event: 'stock_alert_test_failed', vendorId, error: outcome.error });
  return 'failed';
}
