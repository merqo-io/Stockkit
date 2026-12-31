// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { startTransition } from 'react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AlertsSection } from './alerts-section';

const mocks = vi.hoisted(() => ({
  setStockAlerts: vi.fn(),
  sendTestAlert: vi.fn(),
  connectTelegram: vi.fn(),
  disconnectTelegram: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('./alerts-actions', () => mocks);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const off = { enabled: false, lastSentAt: null };
const theSwitch = () => screen.getByRole('switch', { name: 'Low-stock alerts' });
const testButton = () => screen.getByRole('button', { name: 'Send test' });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.setStockAlerts.mockResolvedValue({ success: true });
});

describe('AlertsSection connection', () => {
  it('shows a linked vendor as connected, with a usable switch', async () => {
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(theSwitch()).toBeEnabled();
    expect(testButton()).toBeInTheDocument();
    expect(theSwitch()).toHaveAccessibleDescription(
      'When a product is low or runs out. Quiet from 10\u00a0pm to 8\u00a0am.'
    );

    await user.click(screen.getByRole('button', { name: /disconnect/i }));
    expect(screen.getByText(/all your merqo kits/i)).toBeInTheDocument();
  });

  it('offers only to connect when not linked and alerts are off', () => {
    render(<AlertsSection linkStatus="unlinked" settings={off} />);

    expect(screen.getByRole('button', { name: /connect telegram/i })).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /send test|sending/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/10 pm/)).not.toBeInTheDocument();
  });

  it('offers only to connect when not linked and settings could not be read', () => {
    render(<AlertsSection linkStatus="unlinked" settings={null} />);

    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText(/could not load your alert settings/i)).not.toBeInTheDocument();
  });

  it('says it could not check, without claiming either state', async () => {
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="unknown" settings={off} />);

    expect(screen.getByText(/could not check whether telegram is connected/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /disconnect/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /connect telegram/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /send test|sending/i })).not.toBeInTheDocument();
    expect(theSwitch()).toBeDisabled();
    expect(
      screen.getByText('The Telegram connection could not be checked. Try again.')
    ).toBeInTheDocument();
    expect(theSwitch()).toHaveAccessibleDescription(/could not be checked/);
    expect(screen.queryByText(/connect telegram before/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /check again/i }));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('opens the link in a pop-up that stays open while the connection is checked', async () => {
    mocks.connectTelegram.mockResolvedValue({
      success: true,
      deepLink: 'https://t.me/bot?start=x',
      qrSvgMarkup: '<svg></svg>',
    });
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="unlinked" settings={off} />);

    await user.click(screen.getByRole('button', { name: /connect telegram/i }));
    const dialog = screen.getByRole('dialog', { name: /connect telegram/i });
    expect(dialog).toHaveTextContent(/this code works once, for 30 minutes/i);
    await user.click(within(dialog).getByRole('button', { name: /check connection/i }));

    expect(mocks.refresh).toHaveBeenCalled();
    expect(await within(dialog).findByText(/not connected yet/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /open telegram/i })).toBeInTheDocument();
  });

  it('shows the check as pending while the refresh transition runs', async () => {
    let finish: () => void = () => {};
    mocks.refresh.mockImplementation(() => {
      startTransition(() => new Promise<void>((resolve) => (finish = resolve)));
    });
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="unknown" settings={off} />);

    await user.click(screen.getByRole('button', { name: /check again/i }));
    expect(screen.getByRole('button', { name: /checking/i })).toBeDisabled();

    await act(async () => finish());
    expect(screen.getByRole('button', { name: /check again/i })).toBeEnabled();
  });

  it.each(['unlinked', 'unknown'] as const)(
    'lets a vendor turn alerts off when the link is %s',
    async (linkStatus) => {
      const user = userEvent.setup();
      render(<AlertsSection linkStatus={linkStatus} settings={{ ...off, enabled: true }} />);

      await user.click(theSwitch());

      expect(mocks.setStockAlerts).toHaveBeenCalledWith(false);
    }
  );

  it('warns that nothing is sent when alerts are on without a link', () => {
    render(<AlertsSection linkStatus="unlinked" settings={{ ...off, enabled: true }} />);

    expect(
      screen.getByText(/alerts are on but telegram is not connected, so nothing is sent\./i)
    ).toHaveTextContent(/switch alerts off and on to get a summary of what is low now/i);
    expect(theSwitch()).toHaveAccessibleDescription(/nothing is sent/);
    expect(screen.queryByRole('button', { name: /send test|sending/i })).not.toBeInTheDocument();
  });
});

describe('AlertsSection connect and disconnect', () => {
  async function confirmDisconnect() {
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);
    await user.click(screen.getByRole('button', { name: /disconnect/i }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: /disconnect/i }));
  }

  async function connect() {
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="unlinked" settings={off} />);
    await user.click(screen.getByRole('button', { name: /connect telegram/i }));
  }

  it('disconnects after confirming and refreshes', async () => {
    mocks.disconnectTelegram.mockResolvedValue({ success: true });

    await confirmDisconnect();

    expect(mocks.disconnectTelegram).toHaveBeenCalledOnce();
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it.each([
    [
      'a failure result',
      () => mocks.disconnectTelegram.mockResolvedValue({ success: false, error: 'No' }),
    ],
    ['a rejected call', () => mocks.disconnectTelegram.mockRejectedValue(new Error('offline'))],
  ])('shows an error when disconnecting gets %s', async (_name, arrange) => {
    arrange();

    await confirmDisconnect();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Could not disconnect Telegram. Try again.')
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('asks for a link when the vendor connects', async () => {
    mocks.connectTelegram.mockResolvedValue({
      success: true,
      deepLink: 'https://t.me/bot?start=x',
      qrSvgMarkup: '<svg></svg>',
    });

    await connect();

    expect(mocks.connectTelegram).toHaveBeenCalledOnce();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a failure result',
      () => mocks.connectTelegram.mockResolvedValue({ success: false, error: 'No' }),
    ],
    ['a rejected call', () => mocks.connectTelegram.mockRejectedValue(new Error('offline'))],
  ])('shows an error when connecting gets %s', async (_name, arrange) => {
    arrange();

    await connect();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Could not create a Telegram link. Try again.')
    );
  });
});

describe('AlertsSection switch', () => {
  it('turns alerts on and refreshes', async () => {
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    await user.click(theSwitch());

    expect(mocks.setStockAlerts).toHaveBeenCalledWith(true);
    expect(toast.success).toHaveBeenCalledWith('Low-stock alerts on');
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it.each([
    [
      'a failure result',
      () => mocks.setStockAlerts.mockResolvedValue({ success: false, error: 'No' }),
      'No',
    ],
    [
      'a rejected call',
      () => mocks.setStockAlerts.mockRejectedValue(new Error('offline')),
      'Could not change alerts. Try again.',
    ],
  ])('reports %s and keeps the switch off', async (_name, arrange, message) => {
    arrange();
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    await user.click(theSwitch());

    expect(toast.error).toHaveBeenCalledWith(message);
    expect(theSwitch()).not.toBeChecked();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('turns alerts on when the label is touched', async () => {
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    await user.pointer({ keys: '[TouchA]', target: screen.getByText('Low-stock alerts') });

    expect(mocks.setStockAlerts).toHaveBeenCalledWith(true);
  });

  it('says when settings could not be loaded', () => {
    render(<AlertsSection linkStatus="linked" settings={null} />);

    expect(screen.getByText(/could not load your alert settings/i)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});

describe('AlertsSection last alert', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T04:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['this year, in Singapore time', '2026-12-30T04:50:00Z', 'Last alert 30 Dec, 12:50 pm'],
    ['just after midnight', '2026-12-23T16:05:00Z', 'Last alert 24 Dec, 12:05 am'],
    ['an earlier year', '2025-12-24T00:30:00Z', 'Last alert 24 Dec 2025, 8:30 am'],
    ['a year that only differs in UTC', '2025-12-31T17:00:00Z', 'Last alert 1 Jan, 1:00 am'],
  ])('shows a time from %s', (_name, lastSentAt, text) => {
    render(<AlertsSection linkStatus="linked" settings={{ enabled: true, lastSentAt }} />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('sits in the footer beside the buttons, not in the switch row', () => {
    render(<AlertsSection linkStatus="linked" settings={off} />);

    const note = screen.getByText('No alert sent yet.');
    const disconnect = screen.getByRole('button', { name: /disconnect/i });
    expect(note.closest('label')).toBeNull();
    expect(note.parentElement).toContainElement(disconnect);
    expect(theSwitch()).not.toHaveAccessibleDescription(/alert sent/i);
  });

  it('is left out when settings could not be read', () => {
    render(<AlertsSection linkStatus="linked" settings={null} />);

    expect(screen.queryByText(/last alert|alert sent/i)).not.toBeInTheDocument();
  });
});

describe('AlertsSection card description', () => {
  const description = 'Get a Telegram message when a product turns low or out of stock.';

  it.each([
    ['linked', off],
    ['unknown', off],
    ['unlinked', { ...off, enabled: true }],
  ] as const)('is left out above the alerts row when %s', (linkStatus, settings) => {
    render(<AlertsSection linkStatus={linkStatus} settings={settings} />);

    expect(theSwitch()).toBeInTheDocument();
    expect(screen.queryByText(description)).not.toBeInTheDocument();
  });

  it.each([
    ['unlinked', off],
    ['unlinked', null],
    ['unknown', null],
    ['linked', null],
  ] as const)('says what the card does when there is no row (%s)', (linkStatus, settings) => {
    render(<AlertsSection linkStatus={linkStatus} settings={settings} />);

    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
  });
});

describe('AlertsSection test message', () => {
  it('sits beside Disconnect in the connection row, below the alerts', () => {
    render(<AlertsSection linkStatus="linked" settings={off} />);

    const disconnect = screen.getByRole('button', { name: /disconnect/i });
    expect(testButton().parentElement).toBe(disconnect.parentElement);
    expect(theSwitch().compareDocumentPosition(testButton())).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  it('reads Sending while the message is on its way', async () => {
    let finish: (result: unknown) => void = () => {};
    mocks.sendTestAlert.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    await user.click(testButton());

    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    // An unsettled action would keep every later transition pending.
    await act(async () => finish({ success: true, result: 'sent' }));
    expect(testButton()).toBeEnabled();
  });

  it('announces the result outside the button row', async () => {
    mocks.sendTestAlert.mockResolvedValue({ success: true, result: 'sent' });
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    await user.click(testButton());

    const result = await screen.findByText(/test message sent/i);
    expect(result).toHaveAttribute('role', 'status');
    expect(testButton().parentElement).not.toContainElement(result);
  });

  it('forgets the result once the vendor disconnects', async () => {
    mocks.sendTestAlert.mockResolvedValue({ success: true, result: 'sent' });
    mocks.disconnectTelegram.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);
    await user.click(testButton());
    await screen.findByText(/test message sent/i);

    await user.click(screen.getByRole('button', { name: /disconnect/i }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: /disconnect/i }));

    await waitFor(() => expect(screen.queryByText(/test message sent/i)).not.toBeInTheDocument());
  });

  it.each([
    [{ success: true, result: 'sent' }, /test message sent/i],
    [{ success: true, result: 'not_linked' }, /not connected, so no test message/i],
    [{ success: true, result: 'failed' }, /could not confirm/i],
    [{ success: false, error: 'Too many tries.' }, /too many tries/i],
  ])('reports %o', async (result, message) => {
    mocks.sendTestAlert.mockResolvedValue(result);
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    await user.click(testButton());

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/delivered/i)).not.toBeInTheDocument();
  });

  it('reports a failure when the call rejects', async () => {
    mocks.sendTestAlert.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    await user.click(testButton());

    expect(await screen.findByText(/could not confirm/i)).toBeInTheDocument();
  });
});
