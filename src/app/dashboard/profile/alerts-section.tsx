'use client';

import type { LinkStatus } from '@/lib/alerts/telegram-link';
import { Section, ToggleRow, VendorTelegramSection } from '@merqo/ui';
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
  return (
    <section aria-labelledby="alerts-heading" className="space-y-4">
      <h2 id="alerts-heading" className="text-lg font-semibold tracking-tight">
        Alerts
      </h2>
      <TelegramConnection linkStatus={linkStatus} />
      <LowStockAlerts linkStatus={linkStatus} settings={settings} />
    </section>
  );
}

function TelegramConnection({ linkStatus }: { linkStatus: LinkStatus }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const checkAgain = (
    <Button
      type="button"
      variant="outline"
      disabled={refreshing}
      onClick={() => startRefresh(() => router.refresh())}
    >
      Check connection again
    </Button>
  );

  if (linkStatus === 'unknown') {
    return (
      <Section eyebrow="Connection" title="Telegram">
        <p role="status" className="text-muted-foreground text-sm">
          Could not check whether Telegram is connected. Try again later.
        </p>
        {checkAgain}
      </Section>
    );
  }

  if (linkStatus === 'linked') {
    return (
      <VendorTelegramSection
        connected
        disconnectConsequence={DISCONNECT_CONSEQUENCE}
        onDisconnect={async () => {
          const result = await disconnectTelegram();
          if (!result.success) throw new Error(result.error);
          router.refresh();
        }}
        onError={() => toast.error('Could not disconnect Telegram. Try again.')}
      />
    );
  }

  return (
    <div className="space-y-2">
      <VendorTelegramSection
        connected={false}
        onConnect={async () => {
          const result = await connectTelegram();
          if (!result.success) throw new Error(result.error);
          return { deepLink: result.deepLink, qrSvgMarkup: result.qrSvgMarkup };
        }}
        onError={() => toast.error('Could not create a Telegram link. Try again.')}
      />
      <p className="text-muted-foreground text-sm">
        After you press Start in Telegram, check the connection here.
      </p>
      {checkAgain}
    </div>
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
    <Section
      eyebrow="Low stock"
      title="Low-stock alerts"
      description="A Telegram message when a product turns low or out of stock. None are sent from 22:00 to 08:00 Singapore time; they are held until morning. Free on every plan."
    >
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
          <p className="text-muted-foreground text-sm">
            {settings.lastSentAt
              ? `Last alert sent ${sentAtFormat.format(new Date(settings.lastSentAt))} (Singapore time).`
              : 'No alert has been sent yet.'}
          </p>
        </>
      ) : (
        <p role="status" className="text-muted-foreground text-sm">
          Could not load your alert settings. Try again later.
        </p>
      )}
      <Button type="button" variant="outline" disabled={testing} onClick={sendTest}>
        {testing ? 'Sending…' : 'Send a test message'}
      </Button>
      <p role="status" className="text-sm">
        {testResult}
      </p>
    </Section>
  );
}
