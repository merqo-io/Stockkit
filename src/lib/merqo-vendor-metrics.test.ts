import { describe, expect, it } from 'vitest';

import {
  computeVendorMetrics,
  movementWindowStart,
  showsMovementCount,
} from './merqo-vendor-metrics';

const NOW = new Date('2026-12-23T04:00:00.000Z');

describe('movementWindowStart', () => {
  it('is Singapore midnight six days before the Singapore date', () => {
    expect(movementWindowStart(NOW)).toBe('2026-12-16T16:00:00.000Z');
  });

  it('rolls over at Singapore midnight, not UTC midnight', () => {
    expect(movementWindowStart(new Date('2026-12-23T15:59:59.999Z'))).toBe(
      '2026-12-16T16:00:00.000Z'
    );
    expect(movementWindowStart(new Date('2026-12-23T16:00:00.000Z'))).toBe(
      '2026-12-17T16:00:00.000Z'
    );
  });
});

describe('showsMovementCount', () => {
  it('hides the count where the plan caps movement history', () => {
    expect(showsMovementCount('free')).toBe(false);
    expect(showsMovementCount('pro')).toBe(true);
  });
});

describe('computeVendorMetrics', () => {
  it('counts out of stock, below and exactly at the threshold, but not above it', () => {
    const payload = computeVendorMetrics(
      [
        { on_hand: 0, low_stock_threshold: 0 },
        { on_hand: 2, low_stock_threshold: 5 },
        { on_hand: 5, low_stock_threshold: 5 },
        { on_hand: 5.5, low_stock_threshold: 5 },
      ],
      7,
      NOW
    );
    expect(payload.metrics.map((m) => [m.key, m.value])).toEqual([
      ['active_products', '4'],
      ['low_or_out', '3'],
      ['movements_7d', '7'],
    ]);
  });

  it('omits the movement metric when there is no figure to show', () => {
    const payload = computeVendorMetrics([], null, NOW);
    expect(payload.metrics.map((m) => m.key)).toEqual(['active_products', 'low_or_out']);
  });
});
