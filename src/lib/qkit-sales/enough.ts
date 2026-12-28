// Division of decimals lands a hair under whole numbers (0.3 / 0.1), so a
// quotient within rounding error of an integer counts as that integer.
function wholeTimes(onHand: number, qtyPerSale: number): number {
  const times = onHand / qtyPerSale;
  const nearest = Math.round(times);
  const slack = Number.EPSILON * 16 * Math.max(1, Math.abs(times));
  return Math.abs(times - nearest) <= slack ? nearest : Math.floor(times);
}

/**
 * How many more of a menu item the stock covers: the scarcest linked product
 * decides. Null when nothing is linked.
 */
export function enoughFor(parts: { onHand: number; qtyPerSale: number }[]): number | null {
  if (parts.length === 0) return null;
  const times = parts.map(({ onHand, qtyPerSale }) => wholeTimes(onHand, qtyPerSale));
  return Math.max(0, Math.min(...times));
}
