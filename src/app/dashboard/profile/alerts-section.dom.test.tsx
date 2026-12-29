// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
const theSwitch = () => screen.getByRole('switch', { name: /send low-stock alerts/i });
const testButton = () => screen.getByRole('button', { name: /send a test message/i });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.setStockAlerts.mockResolvedValue({ success: true });
});

describe('AlertsSection connection', () => {
  it('shows a linked vendor as connected, with a usable switch', async () => {
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="linked" settings={off} />);

    expect(screen.getByText('Telegram connected')).toBeInTheDocument();
    expect(theSwitch()).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /disconnect/i }));
    expect(screen.getByText(/all your merqo kits/i)).toBeInTheDocument();
  });

  it('offers to connect and blocks the switch when not linked', () => {
    render(<AlertsSection linkStatus="unlinked" settings={off} />);

    expect(screen.getByRole('button', { name: /connect telegram/i })).toBeInTheDocument();
    expect(screen.queryByText('Telegram connected')).not.toBeInTheDocument();
    expect(theSwitch()).toBeDisabled();
    expect(screen.getByText('Connect Telegram before you turn alerts on.')).toBeInTheDocument();
  });

  it('says it could not check, without claiming either state', async () => {
    const user = userEvent.setup();
    render(<AlertsSection linkStatus="unknown" settings={off} />);

    expect(screen.getByText(/could not check whether telegram is connected/i)).toBeInTheDocument();
    expect(screen.queryByText('Telegram connected')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /connect telegram/i })).not.toBeInTheDocument();
    expect(theSwitch()).toBeDisabled();
    expect(
      screen.getByText('The Telegram connection could not be checked. Try again.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/connect telegram before/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /check connection again/i }));
    expect(mocks.refresh).toHaveBeenCalled();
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

  it('shows the last sent time in Singapore time', () => {
    render(
      <AlertsSection
        linkStatus="linked"
        settings={{ enabled: true, lastSentAt: '2026-12-24T00:30:00Z' }}
      />
    );

    expect(screen.getByText(/last alert sent 24 Dec 2026.*8:30/i)).toBeInTheDocument();
  });

  it('says when settings could not be loaded', () => {
    render(<AlertsSection linkStatus="linked" settings={null} />);

    expect(screen.getByText(/could not load your alert settings/i)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});

describe('AlertsSection test message', () => {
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
