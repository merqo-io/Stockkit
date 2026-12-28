import type { AdminAttentionItem, AdminVendorRow } from '@merqo/ui';

import { PAGE_ROUTES } from '@/lib/constants/routes';
import type { Tier } from '@/lib/plan';
import { readAllRows } from '@/lib/read-all-rows';
import { createServiceClient } from '@/lib/supabase/server';
import { readAllVendorTiers } from '@/lib/vendor-entitlement';
import { buildVendorHealth, statusRank, type VendorStatus } from '@/lib/vendor-health';

export const DAY_MS = 24 * 60 * 60 * 1000;

export type AdminVendorListRow = AdminVendorRow & {
  status: VendorStatus;
  plan: Tier;
  createdAt: string;
  productCount: number;
  lastMovementAt: string | null;
  /** Why the vendor needs a look; empty when it does not. */
  attention: AdminAttentionItem[];
};

/** Why a vendor has this status, in plain words. */
export function attentionFor(signals: {
  status: VendorStatus;
  productCount: number;
  movements30d: number;
  waste30d: number;
  lastMovementAt: string | null;
}): AdminAttentionItem[] {
  const { status, productCount, movements30d, waste30d, lastMovementAt } = signals;
  if (status === 'attention') {
    return [
      {
        id: 'waste',
        title: `${waste30d} of ${movements30d} stock movements in the last 30 days were waste.`,
      },
    ];
  }
  if (status === 'stuck') {
    return [
      productCount === 0
        ? { id: 'no-products', title: 'No products added since signing up.' }
        : { id: 'no-movements', title: 'Has products but has never recorded a stock movement.' },
    ];
  }
  if (status === 'quiet') {
    const days = lastMovementAt
      ? Math.floor((Date.now() - Date.parse(lastMovementAt)) / DAY_MS)
      : null;
    return [
      {
        id: 'quiet',
        title:
          days === null ? 'No stock movement recorded yet.' : `No stock movement for ${days} days.`,
      },
    ];
  }
  return [];
}

/**
 * Every vendor with its status and the reasons for it, most urgent first (ties
 * keep the newest signup on top). Status is derived from the whole ledger, so
 * matching, ordering and paging happen over these rows rather than in a query.
 */
export async function vendorRows(caller: string): Promise<AdminVendorListRow[]> {
  const supabase = await createServiceClient();
  const [vendorsRes, productsRes, movementsRes, tiersRes] = await Promise.all([
    readAllRows((after) => {
      const query = supabase
        .from('vendors')
        .select('id, name, created_at')
        .order('id', { ascending: true })
        .limit(500);
      return after === null ? query : query.gt('id', after);
    }),
    readAllRows((after) => {
      const query = supabase
        .from('products')
        .select('id, vendor_id')
        .order('id', { ascending: true })
        .limit(500);
      return after === null ? query : query.gt('id', after);
    }),
    readAllRows((after) => {
      const query = supabase
        .from('stock_movements')
        .select('id, vendor_id, reason, created_at')
        .order('id', { ascending: true })
        .limit(500);
      return after === null ? query : query.gt('id', after);
    }),
    readAllVendorTiers(supabase),
  ]);
  if (tiersRes.error) throw new Error(`${caller}: ${tiersRes.error}`);
  if (vendorsRes.error) throw new Error(`${caller}: ${vendorsRes.error.message}`);
  if (productsRes.error) throw new Error(`${caller}: ${productsRes.error.message}`);
  if (movementsRes.error) throw new Error(`${caller}: ${movementsRes.error.message}`);

  const health = buildVendorHealth(
    vendorsRes.data ?? [],
    productsRes.data ?? [],
    movementsRes.data ?? [],
    Date.now()
  );

  return (vendorsRes.data ?? [])
    .map((v) => {
      const { status, productCount, movements30d, wasteRatio30d, lastMovementAt } = health.get(
        v.id
      )!;
      return {
        id: v.id,
        name: v.name,
        href: `${PAGE_ROUTES.ADMIN_VENDORS}/${v.id}`,
        plan: tiersRes.tiers.get(v.id) ?? 'free',
        createdAt: v.created_at,
        productCount,
        lastMovementAt,
        status,
        attention: attentionFor({
          status,
          productCount,
          movements30d,
          // The ratio is that count over movements30d, so this recovers the count.
          waste30d: Math.round((wasteRatio30d ?? 0) * movements30d),
          lastMovementAt,
        }),
      };
    })
    .sort(
      (a, b) =>
        statusRank(a.status) - statusRank(b.status) || b.createdAt.localeCompare(a.createdAt)
    );
}
