import { beforeEach, describe, expect, it, vi } from 'vitest';

import { scheduleStockAlerts } from './schedule';

const { afterMock, sendMock } = vi.hoisted(() => ({ afterMock: vi.fn(), sendMock: vi.fn() }));
vi.mock('next/server', () => ({ after: afterMock }));
vi.mock('@/lib/alerts/send', () => ({ sendStockAlerts: sendMock }));

beforeEach(() => {
  afterMock.mockReset();
  sendMock.mockReset().mockResolvedValue({ vendors: 0 });
});

describe('scheduleStockAlerts', () => {
  it('sends for that vendor only, after the response', async () => {
    scheduleStockAlerts('v1');
    expect(sendMock).not.toHaveBeenCalled();
    await afterMock.mock.calls[0]?.[0]();
    expect(sendMock).toHaveBeenCalledWith({ vendorId: 'v1' });
  });

  it('swallows a send failure', async () => {
    sendMock.mockRejectedValue(new Error('down'));
    scheduleStockAlerts('v1');
    await expect(afterMock.mock.calls[0]?.[0]()).resolves.toBeUndefined();
  });

  it('never throws when after() itself is unavailable', () => {
    afterMock.mockImplementation(() => {
      throw new Error('outside a request');
    });
    expect(() => scheduleStockAlerts('v1')).not.toThrow();
  });
});
