import Link from 'next/link';

import type { ActivityRow } from '@/lib/admin-data';
import { PAGE_ROUTES } from '@/lib/constants/routes';
import { stockMovementReasonLabel } from '@/lib/stock';
import { DataTable, EmptyState, Timestamp, type DataTableColumn } from '@merqo/ui';
import { cn } from '@merqo/ui/primitives';

const CARD = 'border-border bg-card rounded-xl border px-3 py-1';

const COLUMNS: DataTableColumn<ActivityRow>[] = [
  {
    header: 'Product',
    cell: (m) => <span className="font-medium">{m.product_name ?? 'Unknown product'}</span>,
    // The pinned column is painted to match the card it sits on.
    className: 'bg-card',
  },
  {
    header: 'Vendor',
    cell: (m) =>
      m.vendor_name === null ? (
        <span className="text-muted-foreground">Unknown vendor</span>
      ) : (
        <Link
          href={`${PAGE_ROUTES.ADMIN_VENDORS}/${m.vendor_id}`}
          className="decoration-border hover:decoration-foreground inline-flex min-h-11 min-w-11 items-center underline underline-offset-4"
        >
          {m.vendor_name}
        </Link>
      ),
  },
  { header: 'Reason', cell: (m) => stockMovementReasonLabel(m.reason) },
  {
    header: 'Change',
    cell: (m) => (
      <span
        className={cn(
          'font-mono font-semibold tabular-nums',
          m.delta > 0 ? 'text-stock-ok' : 'text-stock-out'
        )}
      >
        {m.delta > 0 ? '+' : ''}
        {m.delta}
      </span>
    ),
    align: 'end',
  },
  {
    header: 'When',
    cell: (m) => (
      <Timestamp
        value={m.created_at}
        variant="datetime"
        className="text-muted-foreground font-mono text-xs whitespace-nowrap"
      />
    ),
  },
];

/** The overview's latest stock movements; `null` when they could not be read. */
export function RecentMovements({ rows }: { rows: ActivityRow[] | null }) {
  if (rows === null) {
    return (
      <p role="alert" className={cn(CARD, 'text-destructive py-4 text-sm font-medium')}>
        Could not load recent activity.
      </p>
    );
  }
  return (
    <div className={CARD}>
      <DataTable
        rows={rows}
        columns={COLUMNS}
        getRowKey={(m) => m.id}
        caption="Recent stock movements"
        stickyFirstColumn
        emptyState={<EmptyState size="compact" title="No activity yet." />}
      />
    </div>
  );
}
