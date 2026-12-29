import { describe, expect, it } from 'vitest';

import { buildAlertMessage, type AlertItem } from './message';

const items = (count: number): AlertItem[] =>
  Array.from({ length: count }, (_, i) => ({ name: `Item ${i + 1}`, level: 'low' }));

describe('buildAlertMessage', () => {
  it('uses the singular for one product', () => {
    expect(buildAlertMessage([{ name: 'Rice', level: 'low' }])).toBe(
      'StockKit: 1 product needs restocking.\n\nRice: low'
    );
  });

  it('uses the plural and lists out of stock before low', () => {
    expect(
      buildAlertMessage([
        { name: 'Rice', level: 'low' },
        { name: 'Sugar', level: 'out' },
      ])
    ).toBe('StockKit: 2 products need restocking.\n\nSugar: out of stock\nRice: low');
  });

  it('names all twenty without a remainder line', () => {
    expect(buildAlertMessage(items(20))).not.toContain('more');
  });

  it('stops at twenty names and counts the rest', () => {
    const lines = buildAlertMessage(items(23)).split('\n');
    expect(lines.filter((line) => line.endsWith(': low'))).toHaveLength(20);
    expect(lines.at(-1)).toBe('and 3 more');
  });

  it('stays within the Telegram limit with very long names', () => {
    const long = items(30).map((item) => ({ ...item, name: 'x'.repeat(1000) }));
    expect(buildAlertMessage(long).length).toBeLessThanOrEqual(4096);
  });
});
