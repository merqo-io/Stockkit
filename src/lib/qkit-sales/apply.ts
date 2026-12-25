import { createServiceClient } from '@/lib/supabase/server';

/** Applies completed QKit orders for every vendor with sales on. Never throws. */
export async function applyAllQkitSales(): Promise<void> {
  try {
    const supabase = await createServiceClient();
    const { error } = await supabase.rpc('apply_all_qkit_sales');
    if (error) console.error('qkit sales: apply failed', error.message);
  } catch (error) {
    console.error('qkit sales: apply failed', error);
  }
}
