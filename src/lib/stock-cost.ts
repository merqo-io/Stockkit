/**
 * Preview of the weighted-average cost `record_stock_movement` stores after a
 * priced restock. SQL is the authority; this must round identically, so it
 * works on scaled integers instead of floating point.
 */
export function averageCostCents({
  onHand,
  unitCostCents,
  quantity,
  pricePaidCents,
}: {
  onHand: number;
  unitCostCents: number;
  quantity: number;
  pricePaidCents: number;
}): number {
  if (pricePaidCents === unitCostCents) return unitCostCents;

  const held = toDecimal(onHand);
  const added = toDecimal(quantity);
  const scale = Math.max(held.scale, added.scale);
  const heldUnits = BigInt(held.digits + '0'.repeat(scale - held.scale));
  const addedUnits = BigInt(added.digits + '0'.repeat(scale - added.scale));

  const two = BigInt(2);
  const total = heldUnits + addedUnits;
  const value = heldUnits * BigInt(unitCostCents) + addedUnits * BigInt(pricePaidCents);
  // Half up: integer division of the doubled terms, all of them non-negative.
  return Number((two * value + total) / (two * total));
}

/** The decimal the database receives for a non-negative number, as digits and places. */
function toDecimal(n: number): { digits: string; scale: number } {
  const [mantissa = '0', exponent = '0'] = String(n).split('e');
  const [whole = '0', fraction = ''] = mantissa.split('.');
  const scale = fraction.length - Number(exponent);
  const digits = whole + fraction;
  return scale < 0 ? { digits: digits + '0'.repeat(-scale), scale: 0 } : { digits, scale };
}
