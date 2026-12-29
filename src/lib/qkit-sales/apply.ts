import { randomInt } from 'node:crypto';

import { createServiceClient } from '@/lib/supabase/server';

// sendStockAlerts() needs up to about 51 s of the route's 60: its own 35 s drain
// budget, then a last batch that may wait out two merqo timeouts.
export const SALES_BUDGET_MS = 6_000;
export const SALES_BATCH = 200;
const VENDOR_PAGE = 500;

type ServiceClient = Awaited<ReturnType<typeof createServiceClient>>;
type Budget = { deadline: number; signal: AbortSignal };

function startBudget(): Budget {
  return {
    deadline: Date.now() + SALES_BUDGET_MS,
    // Also cuts off a call still waiting when the budget ends.
    signal: AbortSignal.timeout(SALES_BUDGET_MS),
  };
}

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

// A new order each run, so that when the budget runs out it is not the same
// vendors who miss out every day.
function shuffle(ids: string[]): string[] {
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

async function allEnabledVendors(supabase: ServiceClient, budget: Budget): Promise<string[]> {
  const ids: string[] = [];
  let after: string | null = null;
  while (Date.now() < budget.deadline) {
    const page: string[] = await enabledVendors(supabase, after, budget);
    if (page.length === 0) break;
    ids.push(...page);
    after = page[page.length - 1];
  }
  return ids;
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
 * `SALES_BUDGET_MS`, taking vendors in the order `reorder` gives. A vendor the
 * budget does not reach is left to pg_cron, their next page load or a later
 * run's order. Never throws.
 */
export async function applyAllQkitSales(reorder = shuffle): Promise<void> {
  const budget = startBudget();
  try {
    const supabase = await createServiceClient();
    for (const vendorId of reorder(await allEnabledVendors(supabase, budget))) {
      await applyVendor(supabase, vendorId, budget);
    }
  } catch (error) {
    console.error('qkit sales: apply failed', error);
  }
}

/**
 * Applies one vendor's completed orders. Returns false when the vendor has
 * sales off, after the one read that says so. Throws only when that read
 * fails; a failed apply is logged and left to a later run.
 */
export async function applyVendorQkitSales(vendorId: string): Promise<boolean> {
  const budget = startBudget();
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from('qkit_sales_settings')
    .select('enabled')
    .eq('vendor_id', vendorId)
    .abortSignal(budget.signal)
    .maybeSingle();
  if (error) throw new Error('sales setting read failed');
  if (!data?.enabled) return false;
  try {
    await applyVendor(supabase, vendorId, budget);
  } catch (applyError) {
    console.error('qkit sales: apply failed', applyError);
  }
  return true;
}
