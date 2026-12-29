import { beforeEach, describe, expect, it, vi } from 'vitest';

// Static, so loading the @merqo/ui barrel counts as collection rather than
// against the first test's timeout.
import { listVendors, platformTotals, recentActivity, vendorOverview } from './admin-data';

const { createServiceClientMock } = vi.hoisted(() => ({
  createServiceClientMock: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: createServiceClientMock,
}));

type ChainResult = { data?: unknown; error?: unknown; count?: number };

/**
 * A minimal chainable query-builder stand-in: every filter/shape method
 * (`select`/`order`/`limit`/`in`/`eq`) returns the same object, and the
 * object itself is thenable — mirroring how the real supabase-js builder
 * resolves to `{ data, error }` (or `{ count, error }` for a head-count
 * query) whichever chain link is awaited directly, with no separate
 * terminal method call in production code.
 */
function chain(result: ChainResult) {
  let current = result;
  const obj = {
    select: vi.fn(() => obj),
    order: vi.fn(() => obj),
    gt: vi.fn(() => {
      current = { data: [], error: null };
      return obj;
    }),
    limit: vi.fn(() => obj),
    in: vi.fn(() => obj),
    gte: vi.fn(() => obj),
    eq: vi.fn(() => obj),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve: (value: ChainResult) => void, reject: (reason: unknown) => void) =>
      Promise.resolve(current).then(resolve, reject),
  };
  return obj;
}

/** Builds a fromMock that dispatches to a canned chain per table name. */
function fromByTable(tables: Record<string, ChainResult>) {
  return vi.fn((table: string) => chain(tables[table] ?? { data: [], error: null }));
}

beforeEach(() => {
  createServiceClientMock.mockReset();
});

describe('platformTotals', () => {
  it('aggregates vendor plan counts, product active counts, and a head-count of movements', async () => {
    createServiceClientMock.mockResolvedValue({
      from: fromByTable({
        vendors: { data: [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }], error: null },
        vendor_entitlements: {
          data: [
            { id: 'v2', tier: 'paid', valid_until: null },
            { id: 'v3', tier: 'paid', valid_until: '2000-01-01T00:00:00Z' },
          ],
          error: null,
        },
        products: {
          data: [
            { id: 'p1', is_active: true },
            { id: 'p2', is_active: false },
            { id: 'p3', is_active: true },
          ],
          error: null,
        },
        stock_movements: { count: 42, error: null },
      }),
    });

    const totals = await platformTotals();

    expect(totals).toEqual({
      vendors: 3,
      freeVendors: 2,
      proVendors: 1,
      products: 3,
      activeProducts: 2,
      stockMovements: 42,
      movements7d: 42,
    });
  });

  it('counts only the movements vendors recorded themselves', async () => {
    const from = fromByTable({ stock_movements: { count: 0, error: null } });
    createServiceClientMock.mockResolvedValue({ from });

    await platformTotals();

    // Both counts, all time and last 7 days, carry the filter.
    const reads = from.mock.results.filter((_, i) => from.mock.calls[i][0] === 'stock_movements');
    expect(reads).toHaveLength(2);
    for (const read of reads) {
      expect(read.value.in).toHaveBeenCalledWith('reason', [
        'restock',
        'waste',
        'adjustment',
        'initial',
      ]);
    }
  });

  it('throws a labeled error when the vendors read fails', async () => {
    createServiceClientMock.mockResolvedValue({
      from: fromByTable({
        vendors: { data: null, error: { message: 'connection reset' } },
        products: { data: [], error: null },
        stock_movements: { count: 0, error: null },
      }),
    });

    await expect(platformTotals()).rejects.toThrow('platformTotals: connection reset');
  });
});

describe('recentActivity', () => {
  it('resolves vendor and product names for the latest movements', async () => {
    createServiceClientMock.mockResolvedValue({
      from: fromByTable({
        stock_movements: {
          data: [
            {
              id: 'm1',
              delta: 5,
              reason: 'restock',
              created_at: '2026-08-01T00:00:00Z',
              vendor_id: 'v1',
              product_id: 'p1',
            },
            {
              id: 'm2',
              delta: -2,
              reason: 'waste',
              created_at: '2026-08-02T00:00:00Z',
              vendor_id: 'v2',
              product_id: 'p2',
            },
          ],
          error: null,
        },
        vendors: {
          data: [
            { id: 'v1', name: 'Kopi Stall' },
            { id: 'v2', name: 'Bakery' },
          ],
          error: null,
        },
        products: {
          data: [
            { id: 'p1', name: 'Kopi O' },
            { id: 'p2', name: 'Bread' },
          ],
          error: null,
        },
      }),
    });

    const activity = await recentActivity(15);

    expect(activity).toEqual([
      {
        id: 'm1',
        delta: 5,
        reason: 'restock',
        created_at: '2026-08-01T00:00:00Z',
        vendor_id: 'v1',
        vendor_name: 'Kopi Stall',
        product_name: 'Kopi O',
      },
      {
        id: 'm2',
        delta: -2,
        reason: 'waste',
        created_at: '2026-08-02T00:00:00Z',
        vendor_id: 'v2',
        vendor_name: 'Bakery',
        product_name: 'Bread',
      },
    ]);
  });

  it('returns an empty list without querying vendors/products when there are no movements', async () => {
    const fromMock = fromByTable({
      stock_movements: { data: [], error: null },
    });
    createServiceClientMock.mockResolvedValue({ from: fromMock });

    const activity = await recentActivity();

    expect(activity).toEqual([]);
    expect(fromMock).toHaveBeenCalledTimes(1);
    expect(fromMock).toHaveBeenCalledWith('stock_movements');
  });

  it.each(['vendors', 'products'])(
    'throws rather than showing unknown names when the %s lookup fails',
    async (table) => {
      createServiceClientMock.mockResolvedValue({
        from: fromByTable({
          stock_movements: {
            data: [{ id: 'm1', vendor_id: 'v1', product_id: 'p1' }],
            error: null,
          },
          [table]: { data: null, error: { message: 'lookup down' } },
        }),
      });

      await expect(recentActivity()).rejects.toThrow('recentActivity: lookup down');
    }
  );

  it('throws a labeled error when the movements read fails', async () => {
    createServiceClientMock.mockResolvedValue({
      from: fromByTable({
        stock_movements: { data: null, error: { message: 'timeout' } },
      }),
    });

    await expect(recentActivity()).rejects.toThrow('recentActivity: timeout');
  });
});

describe('vendorOverview', () => {
  const longAgo = '2026-01-01T00:00:00Z';
  const now = () => new Date().toISOString();
  const tables = () => ({
    vendors: {
      data: [
        { id: 'quiet', name: 'Quiet Stall', created_at: longAgo },
        { id: 'wasteful', name: 'Waste Stall', created_at: longAgo },
        { id: 'fine', name: 'Fine Stall', created_at: longAgo },
      ],
      error: null,
    },
    products: {
      data: [
        { id: 'p1', vendor_id: 'quiet' },
        { id: 'p2', vendor_id: 'wasteful' },
        { id: 'p3', vendor_id: 'fine' },
      ],
      error: null,
    },
    stock_movements: {
      data: [
        { id: 'm0', vendor_id: 'quiet', reason: 'restock', created_at: longAgo },
        { id: 'm1', vendor_id: 'wasteful', reason: 'waste', created_at: now() },
        { id: 'm2', vendor_id: 'wasteful', reason: 'waste', created_at: now() },
        { id: 'm3', vendor_id: 'wasteful', reason: 'restock', created_at: now() },
        { id: 'm4', vendor_id: 'wasteful', reason: 'restock', created_at: now() },
        { id: 'm5', vendor_id: 'wasteful', reason: 'restock', created_at: now() },
        { id: 'm6', vendor_id: 'fine', reason: 'restock', created_at: now() },
      ],
      error: null,
    },
  });

  it('lists the vendors needing a look, most urgent first, with the reason', async () => {
    createServiceClientMock.mockResolvedValue({ from: fromByTable(tables()) });

    const { needsLook, statusCounts } = await vendorOverview();

    expect(needsLook.map((v) => [v.name, v.attention.map((a) => a.title)])).toEqual([
      ['Waste Stall', ['2 of 5 stock movements in the last 30 days were waste.']],
      ['Quiet Stall', [expect.stringMatching(/^No stock movement for \d+ days\.$/)]],
    ]);
    expect(needsLook[0].href).toBe('/admin/vendors/wasteful');
    expect(statusCounts).toEqual({ attention: 1, stuck: 0, quiet: 1, new: 0, healthy: 1 });
  });

  it('gives the vendor list the same reasons and the last movement', async () => {
    createServiceClientMock.mockResolvedValue({ from: fromByTable(tables()) });

    const { rows } = await listVendors({ q: 'quiet', status: null, page: 1, filters: {} });

    expect(rows).toHaveLength(1);
    expect(rows[0].lastMovementAt).toBe(longAgo);
    expect(rows[0].attention[0].id).toBe('quiet');
  });

  it('gives sales no say in who needs a look or why', async () => {
    const sales = (['quiet', 'wasteful'] as const).flatMap((vendor_id) =>
      Array.from({ length: 20 }, (_, i) => ({
        id: `${vendor_id}-sale-${i}`,
        vendor_id,
        reason: i % 2 ? 'sale' : 'sale_reversal',
        created_at: now(),
      }))
    );
    const withSales = tables();
    withSales.stock_movements.data.push(...sales);
    createServiceClientMock.mockResolvedValue({ from: fromByTable(withSales) });

    const { needsLook } = await vendorOverview();

    expect(needsLook.map((v) => [v.name, v.attention.map((a) => a.title)])).toEqual([
      ['Waste Stall', ['2 of 5 stock movements in the last 30 days were waste.']],
      ['Quiet Stall', [expect.stringMatching(/^No stock movement for \d+ days\.$/)]],
    ]);
    expect(needsLook[1].lastMovementAt).toBe(longAgo);
  });

  it('throws rather than reporting no vendors when a read fails', async () => {
    createServiceClientMock.mockResolvedValue({
      from: fromByTable({ ...tables(), vendors: { data: null, error: { message: 'boom' } } }),
    });

    await expect(vendorOverview()).rejects.toThrow('boom');
  });
});
