import { describe, expect, it } from 'vitest';

import { averageCostCents } from './stock-cost';

describe('averageCostCents', () => {
  // The same table of cases as supabase/tests/cost-history.test.sql.
  it.each([
    { onHand: 1, unitCostCents: 100, quantity: 1, pricePaidCents: 101, expected: 101 },
    { onHand: 1, unitCostCents: 101, quantity: 1, pricePaidCents: 100, expected: 101 },
    { onHand: 0.5, unitCostCents: 3, quantity: 0.5, pricePaidCents: 4, expected: 4 },
    { onHand: 1.5, unitCostCents: 101, quantity: 1.5, pricePaidCents: 100, expected: 101 },
    { onHand: 0.3, unitCostCents: 100, quantity: 0.1, pricePaidCents: 102, expected: 101 },
    { onHand: 2.25, unitCostCents: 10, quantity: 0.75, pricePaidCents: 12, expected: 11 },
    { onHand: 0.1, unitCostCents: 1, quantity: 0.2, pricePaidCents: 2, expected: 2 },
    { onHand: 3, unitCostCents: 100, quantity: 1, pricePaidCents: 101, expected: 100 },
    {
      onHand: 1.0000001,
      unitCostCents: 100,
      quantity: 0.9999999,
      pricePaidCents: 101,
      expected: 100,
    },
    { onHand: 0, unitCostCents: 500, quantity: 2.5, pricePaidCents: 333, expected: 333 },
    {
      onHand: 10,
      unitCostCents: 1_000_000,
      quantity: 10,
      pricePaidCents: 999_999,
      expected: 1_000_000,
    },
    { onHand: 7, unitCostCents: 40, quantity: 3, pricePaidCents: 0, expected: 28 },
  ])(
    'averages $onHand at $unitCostCents with $quantity at $pricePaidCents to $expected',
    ({ expected, ...restock }) => {
      expect(averageCostCents(restock)).toBe(expected);
    }
  );

  it('leaves the cost alone when the price equals it', () => {
    expect(
      averageCostCents({ onHand: 4, unitCostCents: 250, quantity: 2, pricePaidCents: 250 })
    ).toBe(250);
  });

  it('reads quantities that print in exponent notation', () => {
    expect(
      averageCostCents({ onHand: 1e-7, unitCostCents: 100, quantity: 1e-7, pricePaidCents: 101 })
    ).toBe(101);
    expect(
      averageCostCents({ onHand: 1e21, unitCostCents: 100, quantity: 1e21, pricePaidCents: 200 })
    ).toBe(150);
  });
});

describe('averageCostCents with quantities of different precision', () => {
  it.each([
    { onHand: 1, quantity: 0.25, expected: 120 },
    { onHand: 0.25, quantity: 1, expected: 180 },
  ])('weights $onHand held against $quantity added', ({ expected, ...held }) => {
    expect(averageCostCents({ ...held, unitCostCents: 100, pricePaidCents: 200 })).toBe(expected);
  });

  it('weights a quantity in exponent notation against a plain one', () => {
    expect(
      averageCostCents({ onHand: 1e21, unitCostCents: 100, quantity: 5e20, pricePaidCents: 400 })
    ).toBe(200);
  });
});
