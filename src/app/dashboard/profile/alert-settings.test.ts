import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readAlertSettings } from './alert-settings';

type Result = { data: unknown; error: { message: string } | null };

function client(results: Record<string, Result>) {
  return {
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        maybeSingle: async () => results[table],
      };
      return query;
    },
  } as unknown as Parameters<typeof readAlertSettings>[0];
}

const empty: Result = { data: null, error: null };
const failed: Result = { data: null, error: { message: 'boom' } };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('readAlertSettings', () => {
  it('returns the switch and the last sent time', async () => {
    const supabase = client({
      vendor_alert_settings: { data: { telegram_enabled: true }, error: null },
      stock_alerts: { data: { sent_at: '2026-12-24T00:30:00Z' }, error: null },
    });

    await expect(readAlertSettings(supabase, 'v1')).resolves.toEqual({
      enabled: true,
      lastSentAt: '2026-12-24T00:30:00Z',
    });
  });

  it('is off with nothing sent when there are no rows', async () => {
    const supabase = client({ vendor_alert_settings: empty, stock_alerts: empty });

    await expect(readAlertSettings(supabase, 'v1')).resolves.toEqual({
      enabled: false,
      lastSentAt: null,
    });
  });

  it.each(['vendor_alert_settings', 'stock_alerts'])(
    'returns null when reading %s fails',
    async (table) => {
      const supabase = client({
        vendor_alert_settings: empty,
        stock_alerts: empty,
        [table]: failed,
      });

      await expect(readAlertSettings(supabase, 'v1')).resolves.toBeNull();
    }
  );
});
