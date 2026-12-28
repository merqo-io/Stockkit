import { VENDOR_MOVEMENT_LIMIT, type VendorDetail } from '@/lib/admin-data';
import { STOCK_STATUS_DOT_CLASS, STOCK_STATUS_LABEL, stockMovementReasonLabel } from '@/lib/stock';
import { EmptyState, Timestamp } from '@merqo/ui';
import { cn } from '@merqo/ui/primitives';

const LIST = 'border-border bg-card divide-border divide-y rounded-xl border';
const ROW = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm';

export function ProductsPanel({
  products,
  total,
}: {
  products: VendorDetail['products'];
  total: number;
}) {
  if (products.length === 0) return <EmptyState size="compact" title="No products yet." />;
  return (
    <div className="space-y-2">
      <ul className={LIST}>
        {products.map((product) => (
          <li key={product.id} className={ROW}>
            <span className="min-w-0 font-medium wrap-anywhere">{product.name}</span>
            <span className="ml-auto flex items-center gap-3">
              <span className="font-mono tabular-nums">
                {product.onHand} {product.unit}
              </span>
              <span className="text-muted-foreground flex w-20 items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    STOCK_STATUS_DOT_CLASS[product.status]
                  )}
                />
                {STOCK_STATUS_LABEL[product.status]}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {total > products.length && (
        <p className="text-muted-foreground text-sm">
          Showing {products.length} of {total} products, active ones first.
        </p>
      )}
    </div>
  );
}

export function StockMovementsPanel({ movements }: { movements: VendorDetail['movements'] }) {
  if (movements.length === 0) {
    return <EmptyState size="compact" title="No stock movements yet." />;
  }
  return (
    <div className="space-y-2">
      <ul className={LIST}>
        {movements.map((movement) => (
          // Stacked on a phone, so long and short names line up the same way.
          <li
            key={movement.id}
            className={cn(ROW, 'flex-col items-start sm:flex-row sm:items-center')}
          >
            <span className="min-w-0 wrap-anywhere">
              <span className="font-medium">{movement.productName ?? 'Unknown product'}</span>
              <span className="text-muted-foreground ml-2">
                {stockMovementReasonLabel(movement.reason)}
              </span>
            </span>
            <span className="flex items-center gap-3 sm:ml-auto">
              <span
                className={cn(
                  'font-mono font-semibold tabular-nums',
                  movement.delta > 0 ? 'text-stock-ok' : 'text-stock-out'
                )}
              >
                {movement.delta > 0 ? '+' : ''}
                {movement.delta}
              </span>
              <span className="text-muted-foreground font-mono text-xs">
                <Timestamp value={movement.createdAt} variant="datetime" />
              </span>
            </span>
          </li>
        ))}
      </ul>
      {/* The vendor's totals leave sales out, so they cannot tell whether this list is cut off. */}
      {movements.length >= VENDOR_MOVEMENT_LIMIT && (
        <p className="text-muted-foreground text-sm">Latest {movements.length} movements.</p>
      )}
    </div>
  );
}
