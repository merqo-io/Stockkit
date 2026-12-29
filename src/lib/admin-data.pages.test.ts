import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeSupabase, type FakeRow } from '../../test/fake-supabase';

const { createServiceClientMock } = vi.hoisted(() => ({ createServiceClientMock: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({ createServiceClient: createServiceClientMock }));

import {
  listAudit,
  listVendors,
  loadVendor,
  VENDOR_MOVEMENT_LIMIT,
  VENDOR_PRODUCT_LIMIT,
} from '@/lib/admin-data';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-24T04:00:00Z');
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const KOPI = uuid(1);
const TOAST = uuid(2);
const NEWBIE = uuid(3);
const STAFF = uuid(9);

const vendor = (id: string, name: string, days: number) => ({ id, name, created_at: ago(days) });
const product = (id: string, vendorId: string, name: string, extra: FakeRow = {}) => ({
  id,
  vendor_id: vendorId,
  name,
  unit: 'kg',
  on_hand: 5,
  low_stock_threshold: 2,
  is_active: true,
  ...extra,
});
const movement = (
  n: number,
  { vendorId = KOPI, productId = 'p1', days = 1, reason = 'restock' } = {}
) => ({
  id: `m${String(n).padStart(5, '0')}`,
  vendor_id: vendorId,
  product_id: productId,
  delta: reason === 'restock' ? 3 : -1,
  reason,
  created_at: ago(days),
});

function use(options: Parameters<typeof fakeSupabase>[0]) {
  const client = fakeSupabase(options);
  createServiceClientMock.mockResolvedValue(client);
  return client;
}

beforeEach(() => {
  createServiceClientMock.mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

describe('listVendors', () => {
  const tables = {
    vendors: [
      vendor(KOPI, 'Kopi Corner', 40),
      vendor(TOAST, 'Toast 100%', 30),
      vendor(NEWBIE, 'New Stall', 1),
    ],
    products: [product('p1', KOPI, 'Beans'), product('p2', KOPI, 'Milk')],
    stock_movements: [movement(1)],
    vendor_entitlements: [{ id: KOPI, vendor_id: KOPI, tier: 'paid', valid_until: null }],
  };
  const all = { q: '', status: null, page: 1, filters: {} };

  it('sorts most urgent first and describes each vendor', async () => {
    use({ tables });
    const { rows, total } = await listVendors(all);

    expect(total).toBe(3);
    expect(rows.map((r) => [r.name, r.status])).toEqual([
      ['Toast 100%', 'stuck'],
      ['New Stall', 'new'],
      ['Kopi Corner', 'healthy'],
    ]);
    expect(rows[2]).toMatchObject({
      href: `/admin/vendors/${KOPI}`,
      plan: 'pro',
      productCount: 2,
    });
  });

  it('searches names without case and filters by status', async () => {
    use({ tables });
    expect((await listVendors({ ...all, q: 'kopi' })).rows.map((r) => r.id)).toEqual([KOPI]);
    expect((await listVendors({ ...all, q: '100%' })).rows.map((r) => r.id)).toEqual([TOAST]);
    expect((await listVendors({ ...all, status: 'new' })).rows.map((r) => r.id)).toEqual([NEWBIE]);
    expect(await listVendors({ ...all, q: 'kopi', status: 'new' })).toEqual({
      rows: [],
      total: 0,
    });
  });

  it('pages the matching rows and keeps the total', async () => {
    const vendors = Array.from({ length: 30 }, (_, i) =>
      vendor(uuid(100 + i), `Stall ${i}`, 10 + i)
    );
    use({ tables: { vendors } });
    const second = await listVendors({ ...all, page: 2 });

    expect(second.total).toBe(30);
    expect(second.rows).toHaveLength(5);
    expect(second.rows[0].name).toBe('Stall 25');
  });

  it.each(['vendors', 'products', 'stock_movements', 'vendor_entitlements'])(
    'throws when the %s read fails',
    async (table) => {
      use({ tables, failing: [table] });
      await expect(listVendors(all)).rejects.toThrow('listVendors');
    }
  );
});

describe('loadVendor', () => {
  const tables = {
    vendors: [vendor(KOPI, 'Kopi Corner', 40), vendor(TOAST, 'Toast Hut', 40)],
    products: [
      product('p1', KOPI, 'Beans', { on_hand: 1 }),
      product('p2', KOPI, 'Milk', { on_hand: 0 }),
      product('p3', KOPI, 'Aged syrup', { is_active: false }),
      product('p4', TOAST, 'Bread'),
    ],
    stock_movements: [
      movement(1, { days: 2, reason: 'waste' }),
      movement(2, { days: 3, reason: 'waste' }),
      movement(3, { productId: 'p2', days: 4 }),
      movement(4, { productId: 'p2', days: 5 }),
      movement(5, { productId: 'p2', days: 6 }),
      movement(6, { productId: 'p2', days: 60, reason: 'waste' }),
      movement(7, { vendorId: TOAST, productId: 'p4' }),
    ],
    admin_audit: [
      {
        id: 'a1',
        admin_id: KOPI,
        action: 'archive_product',
        target_id: 'p3',
        detail: { name: 'Aged syrup' },
        created_at: ago(1),
      },
      {
        id: 'a2',
        admin_id: STAFF,
        action: 'set_vendor_plan',
        target_id: KOPI,
        detail: { plan: 'pro' },
        created_at: ago(2),
      },
      {
        id: 'a3',
        admin_id: KOPI,
        action: 'set_vendor_plan',
        target_id: TOAST,
        detail: null,
        created_at: ago(3),
      },
      {
        id: 'a4',
        admin_id: TOAST,
        action: 'archive_product',
        target_id: 'p4',
        detail: null,
        created_at: ago(4),
      },
    ],
  };

  it('returns undefined for a malformed id without querying', async () => {
    use({ tables });
    expect(await loadVendor('not-a-uuid')).toBeUndefined();
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it('returns undefined for an unknown vendor', async () => {
    use({ tables });
    expect(await loadVendor(uuid(77))).toBeUndefined();
  });

  it('reads only that vendor and explains its status in words', async () => {
    const client = use({ tables, emails: { [STAFF]: 'staff@merqo.test' } });
    const detail = await loadVendor(KOPI);

    expect(detail).toMatchObject({
      name: 'Kopi Corner',
      status: 'attention',
      plan: 'free',
      productCount: 3,
      activeProductCount: 2,
      movements30d: 5,
      totalMovements: 6,
      lastMovementAt: ago(2),
      attention: [{ id: 'waste', title: '2 of 5 stock movements in the last 30 days were waste.' }],
    });
    expect(detail?.products.map((p) => [p.name, p.status])).toEqual([
      ['Beans', 'low'],
      ['Milk', 'out'],
      ['Aged syrup', 'archived'],
    ]);
    expect(detail?.movements).toHaveLength(6);
    expect(detail?.movements[0]).toMatchObject({ productName: 'Beans', reason: 'waste' });
    expect(detail?.activity.map((e) => [e.id, e.actor])).toEqual([
      ['a1', 'Kopi Corner'],
      ['a2', 'staff@merqo.test'],
    ]);
    // A link from the vendor's own page back to itself would go nowhere.
    expect(detail?.activity.map((e) => e.targetHref)).toEqual([undefined, undefined]);

    for (const read of client.reads) {
      if (read.table === 'admin_audit') continue;
      expect(read.filters.join()).toMatch(/eq:vendor_id|eq:id|in:id/);
    }
  });

  it.each([
    { products: [], movements: [], days: 10, title: 'No products added since signing up.' },
    {
      products: [product('p1', KOPI, 'Beans')],
      movements: [],
      days: 10,
      title: 'Has products but has never recorded a stock movement.',
    },
    {
      products: [product('p1', KOPI, 'Beans')],
      movements: [movement(1, { days: 20 })],
      days: 40,
      title: 'No stock movement for 20 days.',
    },
  ])('says "$title"', async ({ products, movements, days, title }) => {
    use({
      tables: {
        vendors: [vendor(KOPI, 'Kopi', days)],
        products,
        stock_movements: movements,
      },
    });
    expect((await loadVendor(KOPI))?.attention.map((a) => a.title)).toEqual([title]);
  });

  it('has nothing to flag for a healthy vendor', async () => {
    use({
      tables: {
        vendors: [vendor(KOPI, 'Kopi', 40)],
        products: [product('p1', KOPI, 'Beans')],
        stock_movements: [movement(1)],
      },
    });
    expect((await loadVendor(KOPI))?.attention).toEqual([]);
  });

  const stall = (movements: ReturnType<typeof movement>[]) => ({
    vendors: [vendor(KOPI, 'Kopi', 90)],
    products: [product('p1', KOPI, 'Beans')],
    stock_movements: movements,
  });

  it('does not count a sale as the vendor acting', async () => {
    use({
      tables: stall([movement(1, { days: 40 }), movement(2, { days: 1, reason: 'sale' })]),
    });

    const detail = await loadVendor(KOPI);

    expect(detail).toMatchObject({
      status: 'quiet',
      totalMovements: 1,
      movements30d: 0,
      lastMovementAt: ago(40),
    });
    expect(detail?.movements.map((m) => m.reason)).toEqual(['sale', 'restock']);
  });

  it('keeps the waste warning however many sales there are', async () => {
    const own = [1, 2, 3, 4, 5, 6].map((n) =>
      movement(n, { reason: n <= 4 ? 'waste' : 'restock' })
    );
    const sales = Array.from({ length: 100 }, (_, i) => movement(100 + i, { reason: 'sale' }));
    use({ tables: stall([...own, ...sales]) });

    const detail = await loadVendor(KOPI);

    expect(detail?.status).toBe('attention');
    expect(detail?.attention.map((a) => a.title)).toEqual([
      '4 of 6 stock movements in the last 30 days were waste.',
    ]);
  });

  it('lists active products by name and the latest movements newest first', async () => {
    // Stored archived first and out of name and date order, so only the query can sort them.
    const names = Array.from(
      { length: 55 },
      (_, i) => `Item ${String((i * 17) % 55).padStart(2, '0')}`
    );
    const days = Array.from({ length: 20 }, (_, i) => ((i * 7) % 20) + 1);
    use({
      tables: {
        vendors: [vendor(KOPI, 'Kopi', 40)],
        products: [
          product('old-b', KOPI, 'Aaa retired', { is_active: false }),
          product('old-a', KOPI, 'Aab retired', { is_active: false }),
          ...names.map((name, i) => product(`p${i}`, KOPI, name)),
        ],
        stock_movements: days.map((day, i) => movement(i, { days: day, productId: 'p0' })),
      },
    });
    const detail = await loadVendor(KOPI);

    expect(detail?.products.map((p) => p.name)).toEqual(
      [...names].sort((a, b) => a.localeCompare(b)).slice(0, VENDOR_PRODUCT_LIMIT)
    );
    expect(detail?.movements.map((m) => m.createdAt)).toEqual(
      Array.from({ length: VENDOR_MOVEMENT_LIMIT }, (_, i) => ago(i + 1))
    );
    expect(detail?.lastMovementAt).toBe(ago(1));
  });

  it('caps the lists while counting everything past the API row cap', async () => {
    use({
      tables: {
        vendors: [vendor(KOPI, 'Kopi', 40)],
        products: Array.from({ length: 1200 }, (_, i) => product(`p${i}`, KOPI, `Item ${i}`)),
        stock_movements: Array.from({ length: 1500 }, (_, i) => movement(i)),
      },
    });
    const detail = await loadVendor(KOPI);

    expect(detail).toMatchObject({
      productCount: 1200,
      activeProductCount: 1200,
      movements30d: 1500,
      totalMovements: 1500,
    });
    expect(detail?.products).toHaveLength(VENDOR_PRODUCT_LIMIT);
    expect(detail?.movements).toHaveLength(VENDOR_MOVEMENT_LIMIT);
  });

  it.each(['vendors', 'products', 'stock_movements', 'vendor_entitlements', 'admin_audit'])(
    'throws when the %s read fails',
    async (table) => {
      use({ tables, failing: [table] });
      await expect(loadVendor(KOPI)).rejects.toThrow();
    }
  );
});

describe('listAudit', () => {
  const row = (id: string, extra: FakeRow) => ({
    id,
    admin_id: KOPI,
    action: 'archive_product',
    target_id: 'p1',
    detail: null,
    created_at: ago(1),
    ...extra,
  });
  const state = { action: null, from: null, to: null, page: 1 };
  const vendors = [vendor(KOPI, 'Kopi Corner', 40), vendor(TOAST, 'Toast Hut', 40)];

  it("resolves a product action to the acting vendor, not the product's id", async () => {
    use({
      tables: {
        vendors,
        admin_audit: [row('a1', { detail: { name: 'Beans', on_hand: 4 } })],
      },
    });
    const { rows } = await listAudit(state);

    expect(rows).toEqual([
      expect.objectContaining({
        actor: 'Kopi Corner',
        target: 'Kopi Corner',
        detail: 'name: Beans, on_hand: 4',
      }),
    ]);
  });

  it('names System as the actor of a merqo provision', async () => {
    use({
      tables: {
        vendors,
        admin_audit: [
          row('a1', {
            action: 'merqo_vendor_provision',
            target_id: KOPI,
            detail: { actor: 'merqo_system', already_existed: false, plan: 'free' },
          }),
        ],
      },
    });
    const [entry] = (await listAudit(state)).rows;

    expect(entry).toMatchObject({
      actor: 'System',
      target: 'Kopi Corner',
      detail: 'already_existed: false, plan: free',
    });
  });

  it('shows a staff email for staff actions and no vendor where there is none', async () => {
    use({
      tables: {
        vendors,
        admin_audit: [
          row('a1', {
            admin_id: STAFF,
            action: 'set_pricing',
            target_id: null,
            detail: { monthly_cents: 1999 },
          }),
          row('a2', {
            admin_id: uuid(50),
            action: 'delete_product',
            created_at: ago(2),
          }),
        ],
      },
      emails: { [STAFF]: 'staff@merqo.test' },
    });
    const { rows } = await listAudit(state);

    expect(rows[0]).toMatchObject({ actor: 'staff@merqo.test', target: null });
    // A deleted vendor account: the id stays as the actor, never as a vendor.
    expect(rows[1]).toMatchObject({ actor: uuid(50), target: null });
  });

  it('keeps a value that happens to read merqo_system under another key', async () => {
    use({
      tables: {
        vendors,
        admin_audit: [row('a1', { detail: { name: 'merqo_system', on_hand: 1 } })],
      },
    });
    const [entry] = (await listAudit(state)).rows;

    expect(entry).toMatchObject({ actor: 'Kopi Corner', detail: 'name: merqo_system, on_hand: 1' });
  });

  it('still shows a staff row when the email lookup fails', async () => {
    use({
      tables: {
        vendors,
        admin_audit: [row('a1', { admin_id: STAFF, action: 'set_vendor_plan', target_id: KOPI })],
      },
      failing: ['getUserById'],
    });
    const { rows } = await listAudit(state);

    expect(rows).toEqual([expect.objectContaining({ actor: STAFF, target: 'Kopi Corner' })]);
  });

  it('filters by action and by Singapore day', async () => {
    use({
      tables: {
        vendors,
        admin_audit: [
          row('before', { created_at: '2026-12-09T15:59:59Z' }),
          row('inside', { created_at: '2026-12-09T16:00:00Z' }),
          row('other', { created_at: '2026-12-10T02:00:00Z', action: 'set_pricing' }),
          row('after', { created_at: '2026-12-10T16:00:00Z' }),
        ],
      },
    });
    const { rows } = await listAudit({
      ...state,
      action: 'archive_product',
      from: '2026-12-10',
      to: '2026-12-10',
    });

    expect(rows.map((r) => r.id)).toEqual(['inside']);
  });

  it('pages on the server, newest first with the id as tiebreaker', async () => {
    // Ids do not follow time. a24 and a05 share an instant across the page 1/2 boundary.
    const newestFirst = Array.from({ length: 30 }, (_, i) => ({
      id: `a${String((i * 11) % 30).padStart(2, '0')}`,
      days: i === 25 ? 24 : i,
    }));
    // Stored by ascending id, so neither time nor the tiebreaker comes for free.
    const stored = [...newestFirst].sort((a, b) => a.id.localeCompare(b.id));
    use({
      tables: { vendors, admin_audit: stored.map((r) => row(r.id, { created_at: ago(r.days) })) },
    });

    const first = await listAudit(state);
    const second = await listAudit({ ...state, page: 2 });
    expect(first.total).toBe(30);
    expect([first.rows[24].id, second.rows[0].id]).toEqual(['a24', 'a05']);
    expect([...first.rows, ...second.rows].map((r) => r.id)).toEqual(newestFirst.map((r) => r.id));
    expect(await listAudit({ ...state, page: 9 })).toEqual({ rows: [], total: 30 });
  });

  it('throws when the audit read fails', async () => {
    use({ failing: ['admin_audit'] });
    await expect(listAudit(state)).rejects.toThrow('listAudit');
  });
});

describe('listAudit for one vendor', () => {
  const state = { action: null, from: null, to: null, page: 1 };
  const row = (id: string, days: number, extra: FakeRow) => ({
    id,
    admin_id: KOPI,
    action: 'archive_product',
    target_id: 'p1',
    detail: null,
    created_at: ago(days),
    ...extra,
  });
  const tables = {
    vendors: [vendor(KOPI, 'Kopi Corner', 40), vendor(TOAST, 'Toast Hut', 40)],
    admin_audit: [
      row('own-archive', 1, {}),
      row('own-delete', 2, { action: 'delete_product' }),
      row('aimed', 3, { admin_id: STAFF, action: 'set_vendor_plan', target_id: KOPI }),
      // Staff work done from an account that is also this vendor, about someone else.
      row('as-staff', 4, { action: 'set_vendor_plan', target_id: TOAST }),
      row('pricing', 5, { action: 'set_pricing', target_id: null }),
      row('other-vendor', 6, { admin_id: TOAST }),
    ],
  };
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

  it('shows the same history as the vendor page, and names the vendor', async () => {
    use({ tables });
    const log = await listAudit({ ...state, vendor: KOPI });
    const page = await loadVendor(KOPI);

    expect(ids(log.rows)).toEqual(['own-archive', 'own-delete', 'aimed']);
    expect(ids(page!.activity)).toEqual(ids(log.rows));
    expect(log).toMatchObject({ total: 3, vendorName: 'Kopi Corner' });
  });

  it('combines with the action and date filters', async () => {
    use({ tables });
    const byAction = await listAudit({ ...state, vendor: KOPI, action: 'set_vendor_plan' });
    const day = new Date(NOW - 2 * DAY).toISOString().slice(0, 10);
    const byDay = await listAudit({ ...state, vendor: KOPI, from: day, to: day });

    expect(ids(byAction.rows)).toEqual(['aimed']);
    expect(ids(byDay.rows)).toEqual(['own-delete']);
  });

  it('counts only that vendor past the last page', async () => {
    const client = use({ tables });
    expect(await listAudit({ ...state, vendor: KOPI, page: 2 })).toEqual({
      rows: [],
      total: 3,
      vendorName: 'Kopi Corner',
    });
    const audit = client.reads.filter((read) => read.table === 'admin_audit');
    const narrowing = `or:target_id.eq.${KOPI},and(admin_id.eq.${KOPI},action.in.("archive_product","delete_product"))`;
    expect(audit.map((read) => read.filters)).toEqual([[narrowing]]);
  });

  it.each([
    'not-a-uuid',
    '!unrecognised',
    `${KOPI},target_id.not.is.null`,
    `${KOPI}),or(id.not.is.null`,
    '',
  ])('returns nothing for %j without querying', async (value) => {
    use({ tables });
    expect(await listAudit({ ...state, vendor: value })).toEqual({
      rows: [],
      total: 0,
      vendorName: null,
    });
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it('returns nothing for an unknown vendor without reading the log', async () => {
    const client = use({ tables });
    expect(await listAudit({ ...state, vendor: uuid(77) })).toEqual({
      rows: [],
      total: 0,
      vendorName: null,
    });
    expect(client.reads.map((read) => read.table)).toEqual(['vendors']);
  });

  it('throws when the vendor lookup fails', async () => {
    use({ tables, failing: ['vendors'] });
    await expect(listAudit({ ...state, vendor: KOPI })).rejects.toThrow('listAudit');
  });

  it('links a row to its vendor only when that vendor exists', async () => {
    use({
      tables: {
        ...tables,
        admin_audit: [
          row('own', 1, {}),
          row('aimed', 2, { admin_id: STAFF, action: 'set_vendor_plan', target_id: TOAST }),
          row('no-vendor', 3, { admin_id: STAFF, action: 'set_pricing', target_id: null }),
          row('deleted', 4, { admin_id: uuid(50) }),
        ],
      },
    });
    const { rows } = await listAudit(state);

    expect(rows.map((r) => r.targetHref)).toEqual([
      `/admin/vendors/${KOPI}`,
      `/admin/vendors/${TOAST}`,
      undefined,
      undefined,
    ]);
  });
});
