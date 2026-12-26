import { createServiceClient } from '@/lib/supabase/server';

// sendStockAlerts() needs up to about 51 s of the route's 60: its own 35 s drain
// budget, then a last batch that may wait out two merqo timeouts.
export const SALES_BUDGET_MS = 6_000;
export const SALES_BATCH = 200;
const VENDOR_PAGE = 500;

type ServiceClient = Awaited<ReturnType<typeof createServiceClient>>;
type Budget = { deadline: number; signal: AbortSignal };

async function enabledVendors(
  supabase: ServiceClient,
  after: string | null,
  { signal }: Budget
): Promise<string[]> {
  let query = supabase
    .from('qkit_sales_settings')
    .select('vendor_id')
    .eq('enabled', true)
    .order('vendor_id', { ascending: true })
    .limit(VENDOR_PAGE);
  if (after !== null) query = query.gt('vendor_id', after);
  const { data, error } = await query.abortSignal(signal);
  if (error) throw new Error(`vendor list failed: ${error.message}`);
  return data.map((row) => row.vendor_id);
}

/** One call, so one transaction, per batch. A full batch means more may wait. */
async function applyVendor(supabase: ServiceClient, vendorId: string, budget: Budget) {
  let processed = SALES_BATCH;
  while (processed >= SALES_BATCH && Date.now() < budget.deadline) {
    const { data, error } = await supabase
      .rpc('apply_qkit_sales', { p_vendor: vendorId, p_limit: SALES_BATCH })
      .abortSignal(budget.signal);
    if (error) {
      console.error('qkit sales: apply failed', vendorId, error.message);
      return;
    }
    processed = data;
  }
}

/**
 * Applies completed QKit orders for every vendor with sales on, within
 * `SALES_BUDGET_MS`. What is left over is picked up by a later run. Never throws.
 */
export async function applyAllQkitSales(): Promise<void> {
  const budget: Budget = {
    deadline: Date.now() + SALES_BUDGET_MS,
    // Also cuts off a call still waiting when the budget ends.
    signal: AbortSignal.timeout(SALES_BUDGET_MS),
  };
  try {
    const supabase = await createServiceClient();
    let after: string | null = null;
    while (Date.now() < budget.deadline) {
      const vendorIds: string[] = await enabledVendors(supabase, after, budget);
      if (vendorIds.length === 0) return;
      for (const vendorId of vendorIds) await applyVendor(supabase, vendorId, budget);
      after = vendorIds[vendorIds.length - 1];
    }
  } catch (error) {
    console.error('qkit sales: apply failed', error);
  }
}
