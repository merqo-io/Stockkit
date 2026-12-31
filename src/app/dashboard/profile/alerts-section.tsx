'use client';

import type { LinkStatus } from '@/lib/alerts/telegram-link';
import { VendorTelegramSection } from '@merqo/ui';
import { Button, Switch } from '@merqo/ui/primitives';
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
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h12',
});

// Under a year, so a date shown without its year cannot be read as last year's.
const RECENT_ALERT_MS = 183 * 24 * 60 * 60 * 1000;

/** Assembled from parts: the server's and the browser's ICU join them differently. */
function lastAlertText(lastSentAt: string | null): string {
  if (!lastSentAt) return 'No alert sent yet.';
  const sentAt = new Date(lastSentAt);
  const sent = Object.fromEntries(
    sentAtFormat.formatToParts(sentAt).map((part) => [part.type, part.value])
  );
  // Only one of year and time fits beside the card's buttons.
  if (Date.now() - sentAt.getTime() > RECENT_ALERT_MS) {
    return `Last alert ${sent.day} ${sent.month} ${sent.year}`;
  }
  const time = `${sent.hour}:${sent.minute} ${sent.dayPeriod.toLowerCase()}`;
  return `Last alert ${sent.day} ${sent.month}, ${time}`;
}

export function AlertsSection({ linkStatus, settings }: Props) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const linked = linkStatus === 'linked';
  const [testing, startTest] = useTransition();
  const [testResult, setTestResult] = useState<string | null>(null);
  // Without a link there is nothing to set up, except turning off alerts left on.
  const showSettings =
    linked || (settings !== null && (linkStatus === 'unknown' || settings.enabled));

  async function disconnect() {
    const result = await disconnectTelegram();
    if (!result.success) throw new Error(result.error);
    setTestResult(null);
    router.refresh();
  }

  async function connect() {
    const result = await connectTelegram();
    if (!result.success) throw new Error(result.error);
    return { deepLink: result.deepLink, qrSvgMarkup: result.qrSvgMarkup };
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

  const rowShown = showSettings && settings !== null;

  function connectionProps() {
    if (linkStatus === 'unknown') return { connected: 'unknown' as const };
    if (linked) return { connected: true as const, onDisconnect: disconnect };
    return { connected: false as const, onConnect: connect };
  }

  return (
    <VendorTelegramSection
      {...connectionProps()}
      description={
        rowShown ? '' : 'Get a Telegram message when a product turns low or out of stock.'
      }
      note={settings ? lastAlertText(settings.lastSentAt) : undefined}
      disconnectConsequence={DISCONNECT_CONSEQUENCE}
      onCheckConnection={() => startRefresh(() => router.refresh())}
      checking={refreshing}
      actions={
        <Button type="button" variant="outline" disabled={testing} onClick={sendTest}>
          {testing ? 'Sending…' : 'Send test'}
        </Button>
      }
      onError={() =>
        toast.error(
          linked
            ? 'Could not disconnect Telegram. Try again.'
            : 'Could not create a Telegram link. Try again.'
        )
      }
    >
      {showSettings ? <LowStockAlerts linkStatus={linkStatus} settings={settings} /> : null}
      {linked && (
        <p role="status" className="text-sm empty:sr-only">
          {testResult}
        </p>
      )}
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
  const enabled = settings?.enabled ?? false;
  const linked = linkStatus === 'linked';
  const hint = switchHint(linkStatus, enabled);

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

  if (!settings) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        Could not load your alert settings. Try again later.
      </p>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <label htmlFor="stock-alerts" className="min-w-0 flex-1 space-y-1 text-sm">
        <span id="stock-alerts-label" className="block font-medium">
          Low-stock alerts
        </span>
        <span id="stock-alerts-about" className="text-muted-foreground block">
          When a product is low or runs out. Quiet from 10&nbsp;pm to 8&nbsp;am.
        </span>
        {hint ? (
          <span id="stock-alerts-hint" className="block">
            {hint}
          </span>
        ) : null}
      </label>
      <Switch
        id="stock-alerts"
        checked={enabled}
        // Turning off stays possible without a link.
        disabled={saving || (!linked && !enabled)}
        onCheckedChange={toggle}
        aria-labelledby="stock-alerts-label"
        aria-describedby={`stock-alerts-about${hint ? ' stock-alerts-hint' : ''}`}
        className="mt-0.5"
      />
    </div>
  );
}
