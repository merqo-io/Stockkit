import {
  ADMIN_PAGE_SIZE,
  adminActivityRange,
  adminAuditEntry,
  sliceAdminPage,
  type AdminActivityState,
  type AdminAttentionItem,
  type AdminVendorListState,
  type AdminVendorRow,
  type AuditLogEntry,
} from '@merqo/ui';
import { z } from 'zod';

import { PAGE_ROUTES } from '@/lib/constants/routes';
import type { Tier } from '@/lib/plan';
import { readAllRows } from '@/lib/read-all-rows';
import { VENDOR_MOVEMENT_REASONS, productStatusFor, type ProductStatus } from '@/lib/stock';
import { createServiceClient } from '@/lib/supabase/server';
import type { Json } from '@/lib/types';
import { readAllVendorTiers, readVendorTier } from '@/lib/vendor-entitlement';
import {
  buildVendorHealth,
  statusRank,
  vendorStatus,
  type VendorStatus,
} from '@/lib/vendor-health';

export type PlatformTotals = {
  vendors: number;
  freeVendors: number;
  proVendors: number;
  products: number;
  activeProducts: number;
  stockMovements: number;
};

export type ActivityRow = {
  id: string;
  delta: number;
  reason: string;
  created_at: string;
  vendor_name: string | null;
  product_name: string | null;
};

export type AdminVendorListRow = AdminVendorRow & {
  status: VendorStatus;
  plan: Tier;
  createdAt: string;
  productCount: number;
};

export type VendorDetail = {
  name: string;
  status: VendorStatus;
  plan: Tier;
  createdAt: string;
  productCount: number;
  activeProductCount: number;
  movements30d: number;
  totalMovements: number;
  lastMovementAt: string | null;
  attention: AdminAttentionItem[];
  products: {
    id: string;
    name: string;
    unit: string;
    onHand: number;
    status: ProductStatus;
  }[];
  movements: {
    id: string;
    delta: number;
    reason: string;
    createdAt: string;
    productName: string | null;
  }[];
  activity: AuditLogEntry[];
};

export const VENDOR_PRODUCT_LIMIT = 50;
export const VENDOR_MOVEMENT_LIMIT = 15;
const VENDOR_ACTIVITY_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Actions a vendor takes on their own data, so the actor is also the vendor. */
const VENDOR_ACTIONS = ['archive_product', 'delete_product'];
/** Actions only staff took, even when that staff account is also a vendor. */
const STAFF_ACTIONS = ['set_vendor_plan', 'set_pricing'];
const AUDIT_COLUMNS = 'id, admin_id, action, target_id, detail, created_at';
/** Shown in their own columns, or internal to the action runner. */
const HIDDEN_DETAIL = ['reason', 'outcome', 'correlationId'];

type ServiceClient = Awaited<ReturnType<typeof createServiceClient>>;

type AuditRow = {
  id: string;
  admin_id: string;
  action: string;
  target_id: string | null;
  detail: Json | null;
  created_at: string;
};

function detailObject(detail: Json | null): Record<string, Json | undefined> {
  return detail !== null && typeof detail === 'object' && !Array.isArray(detail) ? detail : {};
}

/** The row's `detail` as a flat "key: value, key: value" line. */
function formatDetail(detail: Json | null): string | null {
  const entries = Object.entries(detailObject(detail)).filter(
    ([key, value]) => !HIDDEN_DETAIL.includes(key) && !(key === 'actor' && value === 'merqo_system')
  );
  if (entries.length === 0) return null;
  return entries.map(([key, value]) => `${key}: ${value}`).join(', ');
}

// The admin console spans every vendor, so it reads with the service-role
// client (RLS-exempt) rather than widening the per-vendor policies. Unlike
// loopkit, stockkit's vendors table already carries a `name` column, so
// there's no auth-email-resolution dance here — everything is aggregated in
// TS over flat reads, fine at this scale.

/** Platform-wide totals for the overview stat tiles. */
export async function platformTotals(): Promise<PlatformTotals> {
  const supabase = await createServiceClient();
  const [vendorsRes, productsRes, movementsRes, tiersRes] = await Promise.all([
    readAllRows((after) => {
      const query = supabase
        .from('vendors')
        .select('id')
        .order('id', { ascending: true })
        .limit(500);
      return after === null ? query : query.gt('id', after);
    }),
    readAllRows((after) => {
      const query = supabase
        .from('products')
        .select('id, is_active')
        .order('id', { ascending: true })
        .limit(500);
      return after === null ? query : query.gt('id', after);
    }),
    supabase
      .from('stock_movements')
      .select('id', { count: 'exact', head: true })
      .in('reason', [...VENDOR_MOVEMENT_REASONS]),
    readAllVendorTiers(supabase),
  ]);
  if (tiersRes.error) throw new Error(`platformTotals: ${tiersRes.error}`);
  if (vendorsRes.error) throw new Error(`platformTotals: ${vendorsRes.error.message}`);
  if (productsRes.error) throw new Error(`platformTotals: ${productsRes.error.message}`);
  if (movementsRes.error) throw new Error(`platformTotals: ${movementsRes.error.message}`);

  const vendors = vendorsRes.data ?? [];
  const products = productsRes.data ?? [];

  return {
    vendors: vendors.length,
    freeVendors: vendors.filter((v) => tiersRes.tiers.get(v.id) !== 'pro').length,
    proVendors: vendors.filter((v) => tiersRes.tiers.get(v.id) === 'pro').length,
    products: products.length,
    activeProducts: products.filter((p) => p.is_active).length,
    stockMovements: movementsRes.count ?? 0,
  };
}

/** The most recent stock movements across every vendor, named. */
export async function recentActivity(limit = 15): Promise<ActivityRow[]> {
  const supabase = await createServiceClient();
  const { data: movements, error } = await supabase
    .from('stock_movements')
    .select('id, delta, reason, created_at, vendor_id, product_id')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`recentActivity: ${error.message}`);

  const vendorIds = [...new Set((movements ?? []).map((m) => m.vendor_id))];
  const nameByVendorId = new Map<string, string>();
  if (vendorIds.length) {
    const { data: vendors } = await supabase.from('vendors').select('id, name').in('id', vendorIds);
    for (const v of vendors ?? []) nameByVendorId.set(v.id, v.name);
  }

  const productIds = [...new Set((movements ?? []).map((m) => m.product_id))];
  const nameByProductId = new Map<string, string>();
  if (productIds.length) {
    const { data: products } = await supabase
      .from('products')
      .select('id, name')
      .in('id', productIds);
    for (const p of products ?? []) nameByProductId.set(p.id, p.name);
  }

  return (movements ?? []).map((m) => ({
    id: m.id,
    delta: m.delta,
    reason: m.reason,
    created_at: m.created_at,
    vendor_name: nameByVendorId.get(m.vendor_id) ?? null,
    product_name: nameByProductId.get(m.product_id) ?? null,
  }));
}

/**
 * One page of vendors, most urgent first (ties keep the newest signup on top).
 * Status is derived from the whole ledger, so matching, ordering and paging
 * happen here over every vendor rather than in the query.
 */
export async function listVendors({
  q,
  status,
  page,
}: AdminVendorListState): Promise<{ rows: AdminVendorListRow[]; total: number }> {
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
  if (tiersRes.error) throw new Error(`listVendors: ${tiersRes.error}`);
  if (vendorsRes.error) throw new Error(`listVendors: ${vendorsRes.error.message}`);
  if (productsRes.error) throw new Error(`listVendors: ${productsRes.error.message}`);
  if (movementsRes.error) throw new Error(`listVendors: ${movementsRes.error.message}`);

  const health = buildVendorHealth(
    vendorsRes.data ?? [],
    productsRes.data ?? [],
    movementsRes.data ?? [],
    Date.now()
  );
  const needle = q.toLowerCase();

  const rows = (vendorsRes.data ?? [])
    .map((v) => ({
      id: v.id,
      name: v.name,
      href: `${PAGE_ROUTES.ADMIN_VENDORS}/${v.id}`,
      plan: tiersRes.tiers.get(v.id) ?? 'free',
      createdAt: v.created_at,
      productCount: health.get(v.id)!.productCount,
      status: health.get(v.id)!.status,
    }))
    .filter((v) => v.name.toLowerCase().includes(needle) && (!status || v.status === status))
    .sort(
      (a, b) =>
        statusRank(a.status) - statusRank(b.status) || b.createdAt.localeCompare(a.createdAt)
    );

  return sliceAdminPage(rows, page);
}

/**
 * `admin_audit` rows as the table shows them. The Vendor column only ever holds
 * a vendor's name: a product id is resolved to the vendor who acted on it, and a
 * row with no vendor behind it shows none. Emails are looked up for staff only,
 * never for a vendor acting on their own data. A vendor's name links to their
 * page, except on `currentVendorId`'s page where it would link to itself.
 */
async function toAuditEntries(
  supabase: ServiceClient,
  rows: AuditRow[],
  currentVendorId?: string
): Promise<AuditLogEntry[]> {
  const ids = [...new Set(rows.flatMap((r) => [r.admin_id, r.target_id ?? r.admin_id]))];
  const vendors = new Map<string, string>();
  if (ids.length) {
    const { data, error } = await supabase.from('vendors').select('id, name').in('id', ids);
    if (error) throw new Error(`auditEntries: ${error.message}`);
    for (const v of data ?? []) vendors.set(v.id, v.name);
  }

  const isSystem = (r: AuditRow) => detailObject(r.detail).actor === 'merqo_system';
  const staffIds = new Set(
    rows
      .filter((r) => !isSystem(r) && !VENDOR_ACTIONS.includes(r.action))
      .filter((r) => STAFF_ACTIONS.includes(r.action) || !vendors.has(r.admin_id))
      .map((r) => r.admin_id)
  );
  const emails = new Map<string, string>();
  await Promise.all(
    [...staffIds].map(async (id) => {
      const { data } = await supabase.auth.admin.getUserById(id);
      if (data.user?.email) emails.set(id, data.user.email);
    })
  );

  const actorFor = (r: AuditRow) => {
    if (isSystem(r)) return 'System';
    const email = VENDOR_ACTIONS.includes(r.action) ? undefined : emails.get(r.admin_id);
    return email ?? vendors.get(r.admin_id) ?? r.admin_id;
  };

  return rows.map((r) => {
    const vendorId = VENDOR_ACTIONS.includes(r.action) ? r.admin_id : r.target_id;
    const entry = adminAuditEntry({
      ...r,
      actor: actorFor(r),
      target: (vendorId && vendors.get(vendorId)) || null,
      summary: formatDetail(r.detail),
    });
    if (!vendorId || !vendors.has(vendorId) || vendorId === currentVendorId) return entry;
    return { ...entry, targetHref: `${PAGE_ROUTES.ADMIN_VENDORS}/${vendorId}` };
  });
}

/**
 * Audit rows about one vendor: what they did to their own data, and what was
 * done to them. The activity log and the vendor page share this so both show one
 * history. `vendorId` goes into the filter string: pass only a checked UUID.
 */
function vendorAuditRows(
  supabase: ServiceClient,
  vendorId: string,
  options?: { count: 'exact'; head?: boolean }
) {
  const own = VENDOR_ACTIONS.map((name) => `"${name}"`).join(',');
  return supabase
    .from('admin_audit')
    .select(AUDIT_COLUMNS, options)
    .or(`target_id.eq.${vendorId},and(admin_id.eq.${vendorId},action.in.(${own}))`);
}

/**
 * One page of the audit log, newest first: every vendor's, or `state.vendor`'s.
 * A vendor filter that matches no vendor gives no rows, never the whole log.
 */
export async function listAudit(
  state: AdminActivityState
): Promise<{ rows: AuditLogEntry[]; total: number; vendorName?: string | null }> {
  const vendor = state.vendor ?? undefined;
  const unmatched = { rows: [], total: 0, vendorName: null };
  // `?vendor=` is untrusted, so anything but a UUID stops before any query.
  if (vendor !== undefined && !z.uuid().safeParse(vendor).success) return unmatched;

  const supabase = await createServiceClient();
  let named: { vendorName?: string } = {};
  if (vendor !== undefined) {
    const found = await supabase.from('vendors').select('name').eq('id', vendor).maybeSingle();
    if (found.error) throw new Error(`listAudit: ${found.error.message}`);
    if (!found.data) return unmatched;
    named = { vendorName: found.data.name };
  }
  const { fromInclusive, toExclusive } = adminActivityRange(state);
  // The page and the past-the-end count must apply the same filters.
  const matching = (options: { count: 'exact'; head?: boolean }) => {
    let query =
      vendor === undefined
        ? supabase.from('admin_audit').select(AUDIT_COLUMNS, options)
        : vendorAuditRows(supabase, vendor, options);
    if (state.action) query = query.eq('action', state.action);
    if (fromInclusive) query = query.gte('created_at', fromInclusive);
    if (toExclusive) query = query.lt('created_at', toExclusive);
    return query;
  };
  const start = (state.page - 1) * ADMIN_PAGE_SIZE;
  const { data, count, error } = await matching({ count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(start, start + ADMIN_PAGE_SIZE - 1);
  if (error?.code === 'PGRST103') {
    const past = await matching({ count: 'exact', head: true });
    if (past.error) throw new Error(`listAudit: ${past.error.message}`);
    return { rows: [], total: past.count ?? 0, ...named };
  }
  if (error) throw new Error(`listAudit: ${error.message}`);
  return { rows: await toAuditEntries(supabase, data ?? []), total: count ?? 0, ...named };
}

/** The latest audit rows about one vendor, for their own staff page. */
async function vendorActivity(supabase: ServiceClient, id: string): Promise<AuditLogEntry[]> {
  const { data, error } = await vendorAuditRows(supabase, id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(VENDOR_ACTIVITY_LIMIT);
  if (error) throw new Error(`vendorActivity: ${error.message}`);
  return toAuditEntries(supabase, data ?? [], id);
}

/** Why a vendor has this status, in plain words. */
function attentionFor(signals: {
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

/** A vendor's product totals and the first page of the list, active ones first. */
async function vendorProducts(supabase: ServiceClient, id: string) {
  const count = () =>
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('vendor_id', id);
  const [total, active, list] = await Promise.all([
    count(),
    count().eq('is_active', true),
    supabase
      .from('products')
      .select('id, name, unit, on_hand, low_stock_threshold, is_active')
      .eq('vendor_id', id)
      .order('is_active', { ascending: false })
      .order('name', { ascending: true })
      .limit(VENDOR_PRODUCT_LIMIT),
  ]);
  for (const res of [total, active, list]) {
    if (res.error) throw new Error(`vendorProducts: ${res.error.message}`);
  }
  return {
    total: total.count ?? 0,
    active: active.count ?? 0,
    list: (list.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      unit: p.unit,
      onHand: p.on_hand,
      status: productStatusFor(p),
    })),
  };
}

/**
 * A vendor's ledger totals and latest movements, named by product. The totals
 * and `lastMovementAt` cover the vendor's own actions, as `buildVendorHealth`
 * does; the list shows sales too.
 */
async function vendorLedger(supabase: ServiceClient, id: string) {
  const cutoff = new Date(Date.now() - 30 * DAY_MS).toISOString();
  const count = () =>
    supabase
      .from('stock_movements')
      .select('id', { count: 'exact', head: true })
      .eq('vendor_id', id)
      .in('reason', [...VENDOR_MOVEMENT_REASONS]);
  const [latest, lastOwn, total, recent, waste] = await Promise.all([
    supabase
      .from('stock_movements')
      .select('id, product_id, delta, reason, created_at')
      .eq('vendor_id', id)
      .order('created_at', { ascending: false })
      .limit(VENDOR_MOVEMENT_LIMIT),
    supabase
      .from('stock_movements')
      .select('created_at')
      .eq('vendor_id', id)
      .in('reason', [...VENDOR_MOVEMENT_REASONS])
      .order('created_at', { ascending: false })
      .limit(1),
    count(),
    count().gte('created_at', cutoff),
    count().gte('created_at', cutoff).eq('reason', 'waste'),
  ]);
  for (const res of [latest, lastOwn, total, recent, waste]) {
    if (res.error) throw new Error(`vendorLedger: ${res.error.message}`);
  }

  const productIds = [...new Set((latest.data ?? []).map((m) => m.product_id))];
  const names = new Map<string, string>();
  if (productIds.length) {
    const { data, error } = await supabase
      .from('products')
      .select('id, name')
      .eq('vendor_id', id)
      .in('id', productIds);
    if (error) throw new Error(`vendorLedger: ${error.message}`);
    for (const p of data ?? []) names.set(p.id, p.name);
  }

  return {
    totalMovements: total.count ?? 0,
    movements30d: recent.count ?? 0,
    wasteMovements30d: waste.count ?? 0,
    lastMovementAt: lastOwn.data?.[0]?.created_at ?? null,
    movements: (latest.data ?? []).map((m) => ({
      id: m.id,
      delta: m.delta,
      reason: m.reason,
      createdAt: m.created_at,
      productName: names.get(m.product_id) ?? null,
    })),
  };
}

/**
 * One vendor's staff page, reading that vendor's rows only. Totals are counted
 * by the database because the API caps how many rows a read returns, and the
 * lists are capped on purpose. `undefined` means no such vendor.
 */
export async function loadVendor(id: string): Promise<VendorDetail | undefined> {
  if (!z.uuid().safeParse(id).success) return undefined;
  const supabase = await createServiceClient();
  const vendorRes = await supabase
    .from('vendors')
    .select('id, name, created_at')
    .eq('id', id)
    .maybeSingle();
  if (vendorRes.error) throw new Error(`loadVendor: ${vendorRes.error.message}`);
  const vendor = vendorRes.data;
  if (!vendor) return undefined;

  const [tier, productRows, ledger, activity] = await Promise.all([
    readVendorTier(supabase, id),
    vendorProducts(supabase, id),
    vendorLedger(supabase, id),
    vendorActivity(supabase, vendor.id),
  ]);
  if (tier === null) throw new Error('loadVendor: plan read failed');

  const signals = {
    createdAt: vendor.created_at,
    productCount: productRows.total,
    totalMovements: ledger.totalMovements,
    movements30d: ledger.movements30d,
    wasteMovements30d: ledger.wasteMovements30d,
    lastMovementAt: ledger.lastMovementAt,
  };
  const status = vendorStatus(signals, Date.now());

  return {
    name: vendor.name,
    status,
    plan: tier,
    createdAt: vendor.created_at,
    productCount: signals.productCount,
    activeProductCount: productRows.active,
    movements30d: signals.movements30d,
    totalMovements: signals.totalMovements,
    lastMovementAt: signals.lastMovementAt,
    attention: attentionFor({ ...signals, status, waste30d: signals.wasteMovements30d }),
    products: productRows.list,
    movements: ledger.movements,
    activity,
  };
}
