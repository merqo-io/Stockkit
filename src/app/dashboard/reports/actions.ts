'use server';

import { ENTITLEMENTS } from '@/lib/plan';
import { daySchema } from '@/lib/reports/period';
import { readStockList, stockListCsv } from '@/lib/reports/stock-list';
import { createServerClient } from '@/lib/supabase/server';
import { readVendorTier } from '@/lib/vendor-entitlement';

export type StockListCsvResult = { success: true; csv: string } | { success: false; error: string };

export async function exportStockListCsv(day: string): Promise<StockListCsvResult> {
  const parsed = daySchema.safeParse(day);
  if (!parsed.success) return { success: false, error: 'Invalid date' };

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const tier = (await readVendorTier(supabase, user.id)) ?? 'free';
  if (!ENTITLEMENTS[tier].csvExport) {
    return { success: false, error: 'The stock list CSV is part of Pro.' };
  }

  const { data, error } = await readStockList(supabase, parsed.data);
  if (error) return { success: false, error: 'Could not export the stock list' };
  return { success: true, csv: stockListCsv(data ?? []) };
}
