import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { readAllRows } from '@/lib/read-all-rows';

export type QkitBooth = {
  id: string;
  name: string;
  items: { id: string; name: string }[];
};

export type QkitBoothsResult = { ok: true; booths: QkitBooth[] } | { ok: false };

type QkitBoothRow = {
  id: string;
  vendor_id: string;
  name: string;
  menu_items: unknown;
  created_at: string;
};

type QkitSchema = {
  qkit: {
    Tables: {
      booths: { Row: QkitBoothRow; Insert: never; Update: never; Relationships: [] };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

const menuItemSchema = z.object({ id: z.string().min(1).max(200), name: z.string() });

/**
 * A booth's menu items, priced or not: a free item uses stock too. qkit stores
 * menu_items as free-form JSONB, so entries without an id and a name are
 * skipped rather than failing the whole list.
 */
export function menuItems(raw: unknown): QkitBooth['items'] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, string>();
  for (const entry of raw) {
    const parsed = menuItemSchema.safeParse(entry);
    if (parsed.success) byId.set(parsed.data.id, parsed.data.name);
  }
  return [...byId].map(([id, name]) => ({ id, name }));
}

/**
 * The vendor's own qkit booths, oldest first. qkit.booths is also publicly
 * readable for active booths, so the vendor_id filter is what scopes the list.
 * A failed read is reported, never returned as "no booths".
 */
export async function listVendorQkitBooths<
  Db,
  SchemaName extends string & Exclude<keyof Db, '__InternalSupabase'>,
>(supabase: SupabaseClient<Db, SchemaName>, vendorId: string): Promise<QkitBoothsResult> {
  const qkit = (supabase as unknown as SupabaseClient<QkitSchema, 'qkit'>).schema('qkit');
  const { data, error } = await readAllRows((after) => {
    const query = qkit
      .from('booths')
      .select('id, name, menu_items, created_at')
      .eq('vendor_id', vendorId)
      .order('id', { ascending: true })
      .limit(500);
    return after === null ? query : query.gt('id', after);
  });
  if (error || !data) {
    console.error('qkit booths read failed', error?.message);
    return { ok: false };
  }
  return {
    ok: true,
    booths: data
      .toSorted((a, b) => a.created_at.localeCompare(b.created_at))
      .map((booth) => ({ id: booth.id, name: booth.name, items: menuItems(booth.menu_items) })),
  };
}
