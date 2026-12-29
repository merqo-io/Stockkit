'use client';

import type { LinkStatus } from '@/lib/alerts/telegram-link';
import { ToggleRow, VendorTelegramSection } from '@merqo/ui';
import { Button } from '@merqo/ui/primitives';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';

import {
  connectTelegram,
  disconnectTelegram,
  sendTestAlert,
  setStockAlerts,
} from './alerts-actions';

export interface AlertSettings {
  enabled: boolean;
  lastSentAt: string | null;
}

interface Props {
  linkStatus: LinkStatus;
  /** Null when the settings could not be read. */
  settings: AlertSettings | null;
}

const DISCONNECT_CONSEQUENCE =
  'Low-stock alerts stop. The connection is shared by all your merqo kits, so their Telegram messages stop too. You can connect again later.';

const TEST_RESULTS = {
  sent: 'Test message sent. Check Telegram.',
  not_linked: 'Telegram is not connected, so no test message was sent.',
  failed: 'Could not confirm the test message was sent. Check Telegram before trying again.',
} as const;

const sentAtFormat = new Intl.DateTimeFormat('en-SG', {
  timeZone: 'Asia/Singapore',
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function AlertsSection({ linkStatus, settings }: Props) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const linked = linkStatus === 'linked';
  // Without a link there is nothing to set up, except turning off alerts left on.
  const showSettings =
    linked || (settings !== null && (linkStatus === 'unknown' || settings.enabled));

  async function disconnect() {
    const result = await disconnectTelegram();
    if (!result.success) throw new Error(result.error);
    router.refresh();
  }

  async function connect() {
    const result = await connectTelegram();
    if (!result.success) throw new Error(result.error);
    return { deepLink: result.deepLink, qrSvgMarkup: result.qrSvgMarkup };
  }

  function connectionProps() {
    if (linkStatus === 'unknown') return { connected: 'unknown' as const };
    if (linked) return { connected: true as const, onDisconnect: disconnect };
    return { connected: false as const, onConnect: connect };
  }

  return (
    <VendorTelegramSection
      {...connectionProps()}
      description="Get a Telegram message when a product turns low or out of stock."
      disconnectConsequence={DISCONNECT_CONSEQUENCE}
      onCheckConnection={() => startRefresh(() => router.refresh())}
      checking={refreshing}
      onError={() =>
        toast.error(
          linked
            ? 'Could not disconnect Telegram. Try again.'
            : 'Could not create a Telegram link. Try again.'
        )
      }
    >
      {showSettings ? <LowStockAlerts linkStatus={linkStatus} settings={settings} /> : null}
    </VendorTelegramSection>
  );
}

/** `unknown` must not tell a vendor who may be connected to connect. */
function switchHint(linkStatus: LinkStatus, enabled: boolean): string | undefined {
  if (linkStatus === 'linked') return undefined;
  if (linkStatus === 'unknown') {
    return 'The Telegram connection could not be checked. Try again.';
  }
  return enabled
    ? 'Alerts are on but Telegram is not connected, so nothing is sent. After connecting again, switch alerts off and on to get a summary of what is low now.'
    : 'Connect Telegram before you turn alerts on.';
}

function LowStockAlerts({ linkStatus, settings }: Props) {
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();
  const [testResult, setTestResult] = useState<string | null>(null);
  const enabled = settings?.enabled ?? false;
  const linked = linkStatus === 'linked';

  function toggle(next: boolean) {
    startSave(async () => {
      try {
        const result = await setStockAlerts(next);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        toast.success(next ? 'Low-stock alerts on' : 'Low-stock alerts off');
        router.refresh();
      } catch {
        toast.error('Could not change alerts. Try again.');
      }
    });
  }

  function sendTest() {
    setTestResult(null);
    startTest(async () => {
      try {
        const result = await sendTestAlert();
        setTestResult(result.success ? TEST_RESULTS[result.result] : result.error);
      } catch {
        setTestResult(TEST_RESULTS.failed);
      }
    });
  }

  return (
    <>
      {settings ? (
        <>
          <ToggleRow
            id="stock-alerts"
            label="Send low-stock alerts"
            description={switchHint(linkStatus, enabled)}
            checked={enabled}
            // Turning off stays possible without a link.
            disabled={saving || (!linked && !enabled)}
            onCheckedChange={toggle}
          />
          <div className="text-muted-foreground space-y-1 text-sm">
            <p>
              {settings.lastSentAt
                ? `Last alert sent ${sentAtFormat.format(new Date(settings.lastSentAt))} (Singapore time).`
                : 'No alert has been sent yet.'}
            </p>
            <p>None are sent from 22:00 to 08:00 Singapore time; they are held until morning.</p>
          </div>
        </>
      ) : (
        <p role="status" className="text-muted-foreground text-sm">
          Could not load your alert settings. Try again later.
        </p>
      )}
      {linked && (
        <div className="flex flex-col items-start gap-2">
          <Button type="button" variant="outline" disabled={testing} onClick={sendTest}>
            {testing ? 'Sending…' : 'Send a test message'}
          </Button>
          <p role="status" className="text-sm empty:sr-only">
            {testResult}
          </p>
        </div>
      )}
    </>
  );
}
