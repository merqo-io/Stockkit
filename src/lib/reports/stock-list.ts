import { toCsv } from '@merqo/ui';

import { readAllRows } from '@/lib/read-all-rows';
import type { createServerClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/types';

export type StockListRow = Database['stockkit']['Functions']['stock_list_as_at']['Returns'][number];

/** Every product in the list, sorted by name. The API caps a single response. */
export async function readStockList(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  day: string
) {
  const result = await readAllRows<StockListRow>((after) => {
    const query = supabase
      .rpc('stock_list_as_at', { p_day: day })
      .order('id', { ascending: true })
      .limit(500);
    return after === null ? query : query.gt('id', after);
  });
  result.data?.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return result;
}

// csvCell misses formulas behind leading whitespace or a newline, which a
// product name or unit can carry.
function safeText(value: string): string {
  return /^\s+[=+@-]|^\n/.test(value) ? `'${value}` : value;
}

export function stockListCsv(rows: StockListRow[]): string {
  return toCsv([
    ['product', 'unit', 'quantity', 'unit cost (S$)', 'value (S$)', 'estimated'],
    ...rows.map((r) => [
      safeText(r.name),
      safeText(r.unit),
      r.quantity,
      (r.unit_cost_cents / 100).toFixed(2),
      (r.value_cents / 100).toFixed(2),
      r.estimated ? 'yes' : 'no',
    ]),
  ]);
}
