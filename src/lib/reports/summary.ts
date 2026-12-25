import { formatDate, formatMoney } from '@merqo/ui';

import type { Database } from '@/lib/types';

export type SeriesRow = Database['stockkit']['Functions']['stock_value_series']['Returns'][number];

export function formatChange(cents: number): string {
  const text = formatMoney(cents);
  return Math.round(cents) > 0 ? `+${text}` : text;
}

/** What the report shows for a series of days, oldest first and not empty. */
export function summariseSeries(rows: SeriesRow[]) {
  const first = rows[0];
  const last = rows[rows.length - 1];
  const change = last.value_cents - first.value_cents;
  const direction = change > 0 ? 'rose' : 'fell';
  const movement =
    change === 0
      ? `ended at ${formatMoney(last.value_cents)}, the same as it started`
      : `${direction} from ${formatMoney(first.value_cents)} to ${formatMoney(last.value_cents)}`;

  return {
    valueNow: last.value_cents,
    change,
    changePct: first.value_cents > 0 ? (change / first.value_cents) * 100 : null,
    // Summed unrounded; formatMoney rounds the total once.
    waste: rows.reduce((sum, r) => sum + r.waste_cents, 0),
    wasteEstimated: rows.some((r) => r.waste_estimated),
    restock: rows.reduce((sum, r) => sum + r.restock_cents, 0),
    restockEstimated: rows.some((r) => r.restock_estimated),
    estimated: rows.some((r) => r.estimated),
    includesArchived: last.includes_archived,
    points: rows.map((r) => ({ date: r.day, value: r.value_cents, estimated: r.estimated })),
    summary: `Stock value ${movement}, between ${formatDate(first.day)} and ${formatDate(last.day)}.`,
  };
}
