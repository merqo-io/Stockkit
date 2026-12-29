import { ENTITLEMENTS, type Tier } from '@/lib/plan';
import { stockStatusFor } from '@/lib/stock';

const SG_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Start of the 7 day window: Singapore midnight six days before today, so the
 * window is today plus the six calendar days before it. Singapore has no
 * daylight saving, which makes a fixed offset exact.
 */
export function movementWindowStart(now: Date): string {
  const sgDay = Math.floor((now.getTime() + SG_OFFSET_MS) / DAY_MS);
  return new Date((sgDay - 6) * DAY_MS - SG_OFFSET_MS).toISOString();
}

/**
 * A plan that caps movement history hides older rows, and a count over all rows
 * would reveal how many there are.
 */
export function showsMovementCount(tier: Tier): boolean {
  return ENTITLEMENTS[tier].movementHistoryLimit === null;
}

type StockLevel = { on_hand: number; low_stock_threshold: number };

type VendorMetric = { key: string; label: string; value: string };

/** `recentMovements` is null when the vendor's plan does not show the figure. */
export function computeVendorMetrics(
  activeProducts: StockLevel[],
  recentMovements: number | null,
  now: Date
) {
  // Out of stock counts as well: it is at or below any threshold.
  const lowOrOut = activeProducts.filter(
    (p) => stockStatusFor(p.on_hand, p.low_stock_threshold) !== 'ok'
  ).length;

  const metrics: VendorMetric[] = [
    { key: 'active_products', label: 'Active products', value: String(activeProducts.length) },
    { key: 'low_or_out', label: 'Low or out of stock', value: String(lowOrOut) },
  ];
  if (recentMovements !== null) {
    metrics.push({
      key: 'movements_7d',
      label: 'Stock movements (7 days)',
      value: String(recentMovements),
    });
  }

  return { product: 'stockkit' as const, generated_at: now.toISOString(), metrics };
}
