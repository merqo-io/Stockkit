import { z } from 'zod';

import type { QkitBooth } from '@/lib/qkit-booths';
import { itemKey, type ItemLink, type LinkProduct } from '@/lib/qkit-sales/menu';
import type { createServerClient } from '@/lib/supabase/server';

// Each stays under PostgREST's row cap with room for the one extra row that
// shows the list was cut.
export const UNLINKED_EVENT_LIMIT = 500;
export const LIST_LIMIT = 100;
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const unlinkedSchema = z.array(
  z.object({ booth_id: z.string(), menu_item_id: z.string(), qty: z.number() })
);
const unlinkedEvents = z.array(
  z.object({
    event_id: z.string(),
    order_id: z.string().nullable(),
    emitted_at: z.string(),
    unlinked: z.unknown(),
  })
);
const problemEvents = z.array(
  z.object({
    event_id: z.string(),
    kind: z.enum(['completed', 'uncompleted']),
    outcome: z.enum(['no_items', 'failed']),
    emitted_at: z.string(),
  })
);
const shortfallRows = z.array(
  z.object({
    event_id: z.string(),
    product_id: z.string(),
    qty: z.number(),
    qkit_sale_events: z.object({ emitted_at: z.string() }),
  })
);

export type AttentionRows = {
  unlinked: z.infer<typeof unlinkedEvents>;
  problems: z.infer<typeof problemEvents>;
  shortfalls: z.infer<typeof shortfallRows>;
  cut: { unlinked: boolean; problems: boolean; shortfalls: boolean };
};

/** The last 30 days, newest first; null when any of it cannot be read. */
export async function readAttention(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  vendorId: string,
  now = new Date()
): Promise<AttentionRows | null> {
  const since = new Date(now.getTime() - WINDOW_MS).toISOString();
  try {
    // The raw `error` column is never selected: it is not for vendors.
    const [unlinked, problems, shortfalls] = await Promise.all([
      supabase
        .from('qkit_sale_events')
        .select('event_id, order_id, emitted_at, unlinked')
        .eq('vendor_id', vendorId)
        .gte('emitted_at', since)
        .neq('unlinked', '[]')
        .order('emitted_at', { ascending: false })
        .limit(UNLINKED_EVENT_LIMIT + 1),
      supabase
        .from('qkit_sale_events')
        .select('event_id, kind, outcome, emitted_at')
        .eq('vendor_id', vendorId)
        .gte('emitted_at', since)
        .in('outcome', ['no_items', 'failed'])
        .order('emitted_at', { ascending: false })
        .limit(LIST_LIMIT + 1),
      supabase
        .from('qkit_sale_shortfalls')
        .select('event_id, product_id, qty, qkit_sale_events!inner(emitted_at)')
        .eq('vendor_id', vendorId)
        .is('reversed_at', null)
        .gte('qkit_sale_events.emitted_at', since)
        .order('qkit_sale_events(emitted_at)', { ascending: false })
        .limit(LIST_LIMIT + 1),
    ]);
    const error = unlinked.error ?? problems.error ?? shortfalls.error;
    if (error) {
      console.error('qkit needs attention read failed', error.message);
      return null;
    }
    const u = unlinkedEvents.parse(unlinked.data);
    const p = problemEvents.parse(problems.data);
    const s = shortfallRows.parse(shortfalls.data);
    return {
      unlinked: u.slice(0, UNLINKED_EVENT_LIMIT),
      problems: p.slice(0, LIST_LIMIT),
      shortfalls: s.slice(0, LIST_LIMIT),
      cut: {
        unlinked: u.length > UNLINKED_EVENT_LIMIT,
        problems: p.length > LIST_LIMIT,
        shortfalls: s.length > LIST_LIMIT,
      },
    };
  } catch (error) {
    console.error('qkit needs attention read failed', error);
    return null;
  }
}

export type Attention = {
  unlinked: { key: string; itemName: string; boothName: string; qty: number; lastSold: string }[];
  problems: { id: string; message: string; at: string }[];
  shortfalls: {
    key: string;
    productName: string;
    unit: string;
    qty: number;
    at: string;
  }[];
  cut: AttentionRows['cut'];
};

function problemMessage({ kind, outcome }: AttentionRows['problems'][number]): string {
  if (outcome === 'no_items') {
    return 'An order arrived without its list of items, so no stock was taken.';
  }
  return kind === 'completed'
    ? 'An order could not be counted, so no stock was taken.'
    : 'An undone order could not be counted, so no stock was put back.';
}

/**
 * Words the rows for the vendor. Sold items are grouped per menu item and
 * dropped once that item has a link. `booths` is empty when they could not be
 * read, which leaves the names generic.
 */
export function summariseAttention(
  rows: AttentionRows,
  booths: QkitBooth[],
  links: ItemLink[],
  products: LinkProduct[]
): Attention {
  const linked = new Set(links.map((l) => itemKey(l.booth_id, l.menu_item_id)));
  const boothById = new Map(booths.map((b) => [b.id, b]));
  const productById = new Map(products.map((p) => [p.id, p]));

  const sold = new Map<string, Attention['unlinked'][number]>();
  const seen = new Set<string>();
  // Newest first, so an order completed again after an undo counts once.
  for (const event of rows.unlinked) {
    const order = event.order_id ?? event.event_id;
    for (const line of unlinkedSchema.safeParse(event.unlinked).data ?? []) {
      const key = itemKey(line.booth_id, line.menu_item_id);
      const orderLine = JSON.stringify([order, key]);
      if (linked.has(key) || seen.has(orderLine)) continue;
      seen.add(orderLine);
      const booth = boothById.get(line.booth_id);
      const entry = sold.get(key) ?? {
        key,
        itemName:
          booth?.items.find((i) => i.id === line.menu_item_id)?.name ??
          'An item not on your menu now',
        boothName: booth?.name ?? 'Unknown booth',
        qty: 0,
        lastSold: event.emitted_at,
      };
      entry.qty += line.qty;
      sold.set(key, entry);
    }
  }

  return {
    unlinked: [...sold.values()],
    problems: rows.problems.map((row) => ({
      id: row.event_id,
      message: problemMessage(row),
      at: row.emitted_at,
    })),
    shortfalls: rows.shortfalls.map((row) => ({
      key: `${row.event_id}:${row.product_id}`,
      productName: productById.get(row.product_id)?.name ?? 'Unknown product',
      unit: productById.get(row.product_id)?.unit ?? '',
      qty: row.qty,
      at: row.qkit_sale_events.emitted_at,
    })),
    cut: rows.cut,
  };
}
