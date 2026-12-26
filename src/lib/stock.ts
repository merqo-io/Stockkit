/**
 * Shared stock-level classification, used by the dashboard overview stats and
 * the products workspace's status chips. Thresholds mirror the DB CHECK
 * constraints (on_hand/low_stock_threshold are both >= 0, migration 0001).
 */
import type { StockMovementReason } from './types';

export type StockStatus = 'ok' | 'low' | 'out';
export type ProductStatus = StockStatus | 'archived';

export function stockMovementReasonLabel(reason: string): string {
  return Object.hasOwn(STOCK_MOVEMENT_REASON_LABEL, reason)
    ? STOCK_MOVEMENT_REASON_LABEL[reason as StockMovementReason]
    : reason;
}

export const STOCK_MOVEMENT_REASON_LABEL: Record<StockMovementReason, string> = {
  restock: 'Restock',
  waste: 'Waste',
  adjustment: 'Adjustment',
  initial: 'Initial balance',
  sale: 'Sale',
  sale_reversal: 'Sale undone',
};

/**
 * The reasons a vendor's own actions produce. Sales arrive from QKit by
 * themselves, so they must not count as activity or dilute the waste share.
 */
export const VENDOR_MOVEMENT_REASONS = ['restock', 'waste', 'adjustment', 'initial'] as const;

export function isVendorMovement(movement: { reason: StockMovementReason }): boolean {
  return (VENDOR_MOVEMENT_REASONS as readonly StockMovementReason[]).includes(movement.reason);
}

export function stockStatusFor(onHand: number, lowStockThreshold: number): StockStatus {
  if (onHand <= 0) return 'out';
  if (onHand <= lowStockThreshold) return 'low';
  return 'ok';
}

/**
 * Archived products stay listed so they can be reactivated, but their stock
 * level is no longer actionable, so archived replaces it.
 */
export function productStatusFor(product: {
  is_active: boolean;
  on_hand: number;
  low_stock_threshold: number;
}): ProductStatus {
  if (!product.is_active) return 'archived';
  return stockStatusFor(product.on_hand, product.low_stock_threshold);
}

export const STOCK_STATUS_LABEL: Record<ProductStatus, string> = {
  ok: 'In stock',
  low: 'Low',
  out: 'Out',
  archived: 'Archived',
};

// Neutral on purpose: the green/amber/red tokens are reserved for stock level.
export const STOCK_STATUS_DOT_CLASS: Record<ProductStatus, string> = {
  ok: 'bg-stock-ok',
  low: 'bg-stock-low',
  out: 'bg-stock-out',
  archived: 'bg-muted-foreground',
};
