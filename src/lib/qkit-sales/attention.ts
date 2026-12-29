import { z } from 'zod';

import type { QkitBooth } from '@/lib/qkit-booths';
import { itemKey, type ItemLink, type LinkProduct } from '@/lib/qkit-sales/menu';
import type { createServerClient } from '@/lib/supabase/server';

// Each stays under PostgREST's row cap with room for the one extra row that
// shows the list was cut.
export const UNLINKED_EVENT_LIMIT = 500;
export const LIST_LIMIT = 100;
export const UNDO_LIMIT = 500;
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
const undoEvents = z.array(z.object({ order_id: z.string().nullable(), emitted_at: z.string() }));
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
  undos: z.infer<typeof undoEvents>;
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
    const [unlinked, undos, problems, shortfalls] = await Promise.all([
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
        .select('order_id, emitted_at')
        .eq('vendor_id', vendorId)
        .eq('kind', 'uncompleted')
        .gte('emitted_at', since)
        .order('emitted_at', { ascending: false })
        .limit(UNDO_LIMIT + 1),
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
    const error = unlinked.error ?? undos.error ?? problems.error ?? shortfalls.error;
    if (error) {
      console.error('qkit needs attention read failed', error.message);
      return null;
    }
    const u = unlinkedEvents.parse(unlinked.data);
    const r = undoEvents.parse(undos.data);
    const p = problemEvents.parse(problems.data);
    const s = shortfallRows.parse(shortfalls.data);
    const undone = r.slice(0, UNDO_LIMIT);
    const undosCut = r.length > UNDO_LIMIT;
    // A sale older than the oldest undo read may have an undo that was not
    // read, so it is left out rather than shown as sold.
    const from = undosCut ? Date.parse(undone[undone.length - 1].emitted_at) : -Infinity;
    const checked = u
      .slice(0, UNLINKED_EVENT_LIMIT)
      .filter((event) => Date.parse(event.emitted_at) >= from);
    return {
      unlinked: checked,
      undos: undone,
      problems: p.slice(0, LIST_LIMIT),
      shortfalls: s.slice(0, LIST_LIMIT),
      cut: {
        unlinked: u.length > UNLINKED_EVENT_LIMIT || (undosCut && checked.length < u.length),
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
  unlinked: {
    key: string;
    itemName: string;
    /** Null when the booths could not be read. */
    boothName: string | null;
    qty: number;
    lastSold: string;
  }[];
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

/** When each order was last undone. */
function lastUndos(undos: AttentionRows['undos']): Map<string, number> {
  const at = new Map<string, number>();
  for (const { order_id, emitted_at } of undos) {
    if (order_id === null) continue;
    at.set(order_id, Math.max(Date.parse(emitted_at), at.get(order_id) ?? 0));
  }
  return at;
}

/** The unlinked lines of sales that still stand, newest first, one per order and item. */
function standingSales(rows: AttentionRows) {
  const undoneAt = lastUndos(rows.undos);
  const lines = new Map<string, z.infer<typeof unlinkedSchema>[number] & { soldAt: string }>();
  // Newest first, so an order completed again after an undo counts once.
  for (const event of rows.unlinked) {
    const order = event.order_id ?? event.event_id;
    if (Date.parse(event.emitted_at) < (undoneAt.get(order) ?? 0)) continue;
    for (const line of unlinkedSchema.safeParse(event.unlinked).data ?? []) {
      const key = JSON.stringify([order, line.booth_id, line.menu_item_id]);
      if (!lines.has(key)) lines.set(key, { ...line, soldAt: event.emitted_at });
    }
  }
  return [...lines.values()];
}

function unlinkedByItem(
  rows: AttentionRows,
  booths: QkitBooth[] | null,
  links: ItemLink[]
): Attention['unlinked'] {
  const linked = new Set(links.map((l) => itemKey(l.booth_id, l.menu_item_id)));
  const boothById = new Map((booths ?? []).map((b) => [b.id, b]));
  const unnamed = booths === null ? 'A menu item' : 'An item not on your menu now';
  const sold = new Map<string, Attention['unlinked'][number]>();
  for (const line of standingSales(rows)) {
    const key = itemKey(line.booth_id, line.menu_item_id);
    if (linked.has(key)) continue;
    const booth = boothById.get(line.booth_id);
    const entry = sold.get(key) ?? {
      key,
      itemName: booth?.items.find((i) => i.id === line.menu_item_id)?.name ?? unnamed,
      boothName: booths === null ? null : (booth?.name ?? 'Unknown booth'),
      qty: 0,
      lastSold: line.soldAt,
    };
    entry.qty += line.qty;
    sold.set(key, entry);
  }
  return [...sold.values()];
}

/**
 * Words the rows for the vendor. Sold items are grouped per menu item and
 * dropped once that item has a link or the order has been undone. `booths` is
 * null when they could not be read, which says nothing about the menu.
 */
export function summariseAttention(
  rows: AttentionRows,
  booths: QkitBooth[] | null,
  links: ItemLink[],
  products: LinkProduct[]
): Attention {
  const productById = new Map(products.map((p) => [p.id, p]));

  return {
    unlinked: unlinkedByItem(rows, booths, links),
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
