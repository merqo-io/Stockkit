import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { listAllUsers } from '@/lib/list-all-users';
import { guardMerqoRoute } from '@/lib/merqo-auth';
import {
  computeVendorMetrics,
  movementWindowStart,
  showsMovementCount,
} from '@/lib/merqo-vendor-metrics';
import { readAllRows } from '@/lib/read-all-rows';
import { VENDOR_MOVEMENT_REASONS } from '@/lib/stock';
import { createServiceClient } from '@/lib/supabase/server';
import { withLogging } from '@/lib/utils/with-logging';
import { readVendorTier } from '@/lib/vendor-entitlement';

export const revalidate = 0;

const querySchema = z.object({ email: z.email() });

type ServiceClient = Awaited<ReturnType<typeof createServiceClient>>;

// PostgREST cannot compare two columns, so the low-stock rule runs here over the
// active catalogue only, never over the movement ledger.
function readActiveProducts(supabase: ServiceClient, vendorId: string) {
  return readAllRows((after) => {
    const query = supabase
      .from('products')
      .select('id, on_hand, low_stock_threshold')
      .eq('vendor_id', vendorId)
      .eq('is_active', true)
      .order('id', { ascending: true })
      .limit(500);
    return after === null ? query : query.gt('id', after);
  });
}

async function countMovementsSince(supabase: ServiceClient, vendorId: string, since: string) {
  const { count, error } = await supabase
    .from('stock_movements')
    .select('id', { count: 'exact', head: true })
    .eq('vendor_id', vendorId)
    .in('reason', [...VENDOR_MOVEMENT_REASONS])
    .gte('created_at', since);
  // A missing count is a failed read, not a quiet week.
  return { count, error: error?.message ?? (count === null ? 'count missing' : null) };
}

type VendorLookup = { id: string | null; error: null } | { id: null; error: string };

/** `id` is null when the email has no account or no stockkit vendor row. */
async function findVendorId(supabase: ServiceClient, email: string): Promise<VendorLookup> {
  const usersRes = await listAllUsers(supabase);
  if (usersRes.error) return { id: null, error: usersRes.error.message };

  const key = email.toLowerCase();
  const user = (usersRes.data?.users ?? []).find((u) => u.email?.toLowerCase() === key);
  if (!user) return { id: null, error: null };

  const vendorRes = await supabase.from('vendors').select('id').eq('id', user.id).maybeSingle();
  if (vendorRes.error) return { id: null, error: vendorRes.error.message };
  return { id: vendorRes.data?.id ?? null, error: null };
}

function unavailable(message: string): NextResponse {
  console.error('merqo vendor-metrics: read failed', message);
  return NextResponse.json({ error: 'Upstream unavailable' }, { status: 503 });
}

export const GET = withLogging(async (request: NextRequest): Promise<NextResponse> => {
  const denied = await guardMerqoRoute(request, 'vendor-metrics', 'metrics');
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({ email: searchParams.get('email') ?? '' });
  if (!parsed.success) {
    return NextResponse.json({ error: 'email required' }, { status: 400 });
  }

  const supabase = await createServiceClient();
  const vendor = await findVendorId(supabase, parsed.data.email);
  if (vendor.error !== null) return unavailable(vendor.error);
  if (vendor.id === null) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const tier = await readVendorTier(supabase, vendor.id);
  if (tier === null) {
    return NextResponse.json({ error: 'Upstream unavailable' }, { status: 503 });
  }

  const now = new Date();
  const [products, movements] = await Promise.all([
    readActiveProducts(supabase, vendor.id),
    showsMovementCount(tier)
      ? countMovementsSince(supabase, vendor.id, movementWindowStart(now))
      : null,
  ]);
  if (products.error) return unavailable(products.error.message);
  if (movements?.error) return unavailable(movements.error);

  return NextResponse.json(
    computeVendorMetrics(products.data ?? [], movements?.count ?? null, now)
  );
});
