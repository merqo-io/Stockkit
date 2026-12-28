import { describe, expect, it } from 'vitest';

import { enoughFor } from './enough';

const part = (onHand: number, qtyPerSale: number) => ({ onHand, qtyPerSale });

describe('enoughFor', () => {
  it('is null with nothing linked', () => {
    expect(enoughFor([])).toBeNull();
  });

  it('takes the scarcest product', () => {
    expect(enoughFor([part(10, 2), part(9, 3), part(100, 1)])).toBe(3);
  });

  it.each([
    [0.3, 0.1, 3],
    [0.7, 0.1, 7],
    [1.2, 0.4, 3],
    [1000000, 0.000001, 1e12],
    [2.999, 1, 2],
    [999999.999999, 1, 999999],
    [0.1, 0.3, 0],
    [0, 1, 0],
    [-4, 1, 0],
  ])('floors %s / %s to %s', (onHand, qtyPerSale, times) => {
    expect(enoughFor([part(onHand, qtyPerSale)])).toBe(times);
  });
});
