import type { createServerClient } from '@/lib/supabase/server';

/**
 * Applies the signed-in vendor's completed QKit orders to their stock. Never
 * throws: a page must still show the last known counts.
 */
export async function syncMyQkitSales(
  supabase: Awaited<ReturnType<typeof createServerClient>>
): Promise<void> {
  try {
    const { error } = await supabase.rpc('sync_my_qkit_sales');
    if (error) console.error('qkit sales: sync failed', error.message);
  } catch (error) {
    console.error('qkit sales: sync failed', error);
  }
}
