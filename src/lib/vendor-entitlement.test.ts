import { describe, expect, it, vi } from 'vitest';

import { readAllVendorTiers, readVendorTier } from './vendor-entitlement';

type Client = Parameters<typeof readVendorTier>[0];

function singleRowClient(result: { data: unknown; error: { message: string } | null }) {
  return {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => result }) }),
    }),
  } as unknown as Client;
}

const now = new Date('2026-11-03T00:00:00Z');

describe('readVendorTier', () => {
  it('is free when the vendor has no cache row', async () => {
    expect(await readVendorTier(singleRowClient({ data: null, error: null }), 'v1', now)).toBe(
      'free'
    );
  });

  it('is pro for a live paid row', async () => {
    const client = singleRowClient({ data: { tier: 'paid', valid_until: null }, error: null });
    expect(await readVendorTier(client, 'v1', now)).toBe('pro');
  });

  it('is free once a paid row has lapsed', async () => {
    const client = singleRowClient({
      data: { tier: 'paid', valid_until: '2026-11-02T00:00:00Z' },
      error: null,
    });
    expect(await readVendorTier(client, 'v1', now)).toBe('free');
  });

  it('returns null and logs when the read fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = singleRowClient({ data: null, error: { message: 'connection reset' } });
    expect(await readVendorTier(client, 'v1', now)).toBeNull();
    expect(logged).toHaveBeenCalledWith('readVendorTier failed', 'connection reset');
    logged.mockRestore();
  });
});

describe('readAllVendorTiers', () => {
  it('maps each cached vendor to its resolved tier', async () => {
    const pages = [
      {
        data: [
          { id: 'a', tier: 'paid', valid_until: null },
          { id: 'b', tier: 'paid', valid_until: '2000-01-01T00:00:00Z' },
        ],
        error: null,
      },
      { data: [], error: null },
    ];
    const query = {
      select: () => query,
      order: () => query,
      limit: () => query,
      gt: () => query,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(pages.shift()).then(resolve),
    };
    const client = { from: () => query } as unknown as Parameters<typeof readAllVendorTiers>[0];
    const { tiers, error } = await readAllVendorTiers(client, now);
    expect(error).toBeNull();
    expect(tiers.get('a')).toBe('pro');
    expect(tiers.get('b')).toBe('free');
  });
});

type Row = Record<string, unknown>;

// Honours the columns, filter, order, cursor and page size a read asks for, so a
// wrong one changes what comes back.
function cacheTable(rows: Row[]) {
  let result = [...rows];
  let columns: string[] = [];
  let size = Infinity;
  // PostgREST applies the page size after every filter, whatever the call order.
  const page = () => result.slice(0, size).map(project);
  const project = (row: Row) =>
    Object.fromEntries(
      columns.map((column) => {
        const [alias, source = alias] = column.split(':');
        return [alias, row[source]];
      })
    );
  const query = {
    select: (list: string) => {
      result = [...rows];
      size = Infinity;
      columns = list.split(',').map((column) => column.trim());
      return query;
    },
    eq: (column: string, value: unknown) => {
      result = result.filter((row) => row[column] === value);
      return query;
    },
    gt: (column: string, value: string) => {
      result = result.filter((row) => String(row[column]) > value);
      return query;
    },
    order: (column: string, options?: { ascending?: boolean }) => {
      const direction = options?.ascending === false ? -1 : 1;
      result.sort((a, b) => direction * String(a[column]).localeCompare(String(b[column])));
      return query;
    },
    limit: (rowLimit: number) => {
      size = rowLimit;
      return query;
    },
    maybeSingle: async () => ({ data: page()[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: page(), error: null }).then(resolve),
  };
  return { from: () => query };
}

describe('vendor entitlement reads', () => {
  const paid = (vendorId: string) => ({ vendor_id: vendorId, tier: 'paid', valid_until: null });

  it("reads the asked vendor's own row, not the first one cached", async () => {
    const client = cacheTable([
      { vendor_id: 'a', tier: 'free', valid_until: null },
      paid('b'),
    ]) as unknown as Client;
    expect(await readVendorTier(client, 'b', now)).toBe('pro');
  });

  it('reads every page of the cache, keyed by vendor id', async () => {
    const ids = Array.from({ length: 501 }, (_, i) => `v${String(i).padStart(4, '0')}`);
    const client = cacheTable(ids.toReversed().map(paid)) as unknown as Parameters<
      typeof readAllVendorTiers
    >[0];
    const { tiers, error } = await readAllVendorTiers(client, now);
    expect(error).toBeNull();
    expect([...tiers.keys()].sort()).toEqual(ids);
    expect(new Set(tiers.values())).toEqual(new Set(['pro']));
  });

  it('reports a failed read instead of an empty, all-free map', async () => {
    const query = {
      select: () => query,
      order: () => query,
      limit: () => query,
      gt: () => query,
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: null, error: { message: 'boom' } }).then(resolve),
    };
    const client = { from: () => query } as unknown as Parameters<typeof readAllVendorTiers>[0];
    expect(await readAllVendorTiers(client, now)).toEqual({ tiers: new Map(), error: 'boom' });
  });
});
