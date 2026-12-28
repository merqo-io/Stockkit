import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const { fromMock, listUsersMock, tierMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  listUsersMock: vi.fn(),
  tierMock: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: vi.fn(async () => ({
    from: fromMock,
    auth: { admin: { listUsers: listUsersMock } },
  })),
}));
vi.mock('@/lib/vendor-entitlement', () => ({ readVendorTier: tierMock }));

import { GET } from './route';

// Local copy of merqo's src/lib/vendor-metrics-schema.ts.
const contract = z.object({
  product: z.string(),
  generated_at: z.string().datetime(),
  metrics: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        value: z.string(),
        hint: z.string().optional(),
      })
    )
    .max(8),
});

type Row = Record<string, string | number | boolean>;
type TableName = 'vendors' | 'products' | 'stock_movements';

const tables: Record<TableName, Row[]> = { vendors: [], products: [], stock_movements: [] };
const failing = new Set<TableName>();

// Applies the filters for real, so a dropped vendor, active or date filter
// changes the figures.
function tableStub(table: TableName) {
  const filters: ((row: Row) => boolean)[] = [];
  let head = false;
  const rows = () => tables[table].filter((row) => filters.every((f) => f(row)));
  const failure = () => (failing.has(table) ? { message: 'boom' } : null);
  const add = (filter: (row: Row) => boolean) => {
    filters.push(filter);
    return query;
  };
  const query = {
    select: (_columns: string, options?: { head?: boolean }) => {
      head = options?.head ?? false;
      return query;
    },
    eq: (column: string, value: unknown) => add((row) => row[column] === value),
    in: (column: string, values: unknown[]) => add((row) => values.includes(row[column])),
    gt: (column: string, value: string) => add((row) => String(row[column]) > value),
    gte: (column: string, value: string) =>
      add((row) => Date.parse(String(row[column])) >= Date.parse(value)),
    order: () => query,
    limit: () => query,
    maybeSingle: () =>
      Promise.resolve({ data: failure() ? null : (rows()[0] ?? null), error: failure() }),
    then: (resolve: (value: unknown) => void) =>
      Promise.resolve({
        data: head || failure() ? null : rows(),
        count: failure() ? null : rows().length,
        error: failure(),
      }).then(resolve),
  };
  return query;
}

const EMAIL = 'vendor@business.sg';
const NOW = new Date('2026-12-23T04:00:00.000Z');

function call(search = `?email=${encodeURIComponent(EMAIL)}`, auth = 'Bearer test-secret') {
  return GET(
    new NextRequest(`http://localhost/api/merqo/vendor-metrics${search}`, {
      headers: auth ? { Authorization: auth } : {},
    })
  );
}

function product(id: string, vendorId: string, onHand: number, isActive = true): Row {
  return {
    id,
    vendor_id: vendorId,
    on_hand: onHand,
    low_stock_threshold: 5,
    is_active: isActive,
  };
}

function movement(id: string, vendorId: string, createdAt: string): Row {
  return { id, vendor_id: vendorId, reason: 'restock', created_at: createdAt };
}

async function values() {
  const res = await call();
  expect(res.status).toBe(200);
  const body = contract.parse(await res.json());
  return Object.fromEntries(body.metrics.map((m) => [m.key, m.value]));
}

describe('GET /api/merqo/vendor-metrics (stockkit)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    process.env.MERQO_METRICS_SECRET = 'test-secret';
    tierMock.mockResolvedValue('pro');
    listUsersMock.mockResolvedValue({
      data: { users: [{ id: 'u1', email: EMAIL }] },
      error: null,
    });
    failing.clear();
    tables.vendors = [{ id: 'u1' }, { id: 'u2' }];
    tables.products = [];
    tables.stock_movements = [];
    fromMock.mockImplementation(tableStub);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns a contract payload counting only this vendor', async () => {
    tables.products = [
      product('p1', 'u1', 10),
      product('p2', 'u1', 5),
      product('p3', 'u1', 0),
      product('p4', 'u1', 0, false),
      product('p5', 'u2', 10),
      product('p6', 'u2', 0),
    ];
    tables.stock_movements = [
      movement('m1', 'u1', '2026-12-23T03:00:00.000Z'),
      movement('m2', 'u2', '2026-12-23T03:00:00.000Z'),
    ];

    const res = await call();
    expect(res.status).toBe(200);
    expect(contract.parse(await res.json())).toEqual({
      product: 'stockkit',
      generated_at: NOW.toISOString(),
      metrics: [
        { key: 'active_products', label: 'Active products', value: '3' },
        { key: 'low_or_out', label: 'Low or out of stock', value: '2' },
        { key: 'movements_7d', label: 'Stock movements (7 days)', value: '1' },
      ],
    });
  });

  it('returns zeros for a vendor with no activity', async () => {
    expect(await values()).toEqual({
      active_products: '0',
      low_or_out: '0',
      movements_7d: '0',
    });
  });

  it('503 when the movement count is missing, rather than showing a quiet week', async () => {
    fromMock.mockImplementation((table: TableName) => {
      const query = tableStub(table);
      if (table === 'stock_movements') {
        query.then = (resolve) =>
          Promise.resolve({ data: null, count: null, error: null }).then(resolve);
      }
      return query;
    });
    expect((await call()).status).toBe(503);
  });

  it('counts movements from Singapore midnight six days ago', async () => {
    tables.stock_movements = [
      movement('m1', 'u1', '2026-12-16T15:59:59.999Z'),
      movement('m2', 'u1', '2026-12-16T16:00:00.000Z'),
    ];
    expect((await values()).movements_7d).toBe('1');
  });

  it('leaves automatic sales out of the movement count', async () => {
    tables.stock_movements = [
      movement('m1', 'u1', NOW.toISOString()),
      { ...movement('m2', 'u1', NOW.toISOString()), reason: 'sale' },
      { ...movement('m3', 'u1', NOW.toISOString()), reason: 'sale_reversal' },
    ];
    expect((await values()).movements_7d).toBe('1');
  });

  it('omits the movement count on Free, where history is capped', async () => {
    tierMock.mockResolvedValue('free');
    tables.stock_movements = [movement('m1', 'u1', NOW.toISOString())];
    expect(await values()).toEqual({ active_products: '0', low_or_out: '0' });
    expect(fromMock).not.toHaveBeenCalledWith('stock_movements');
  });

  it('matches the email case-insensitively', async () => {
    const res = await call('?email=VENDOR@business.sg');
    expect(res.status).toBe(200);
  });

  it.each([
    ['the header is missing', ''],
    ['the secret is wrong', 'Bearer nope'],
  ])('401 when %s', async (_name, auth) => {
    const res = await call(undefined, auth);
    expect(res.status).toBe(401);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('401 when MERQO_METRICS_SECRET is unset', async () => {
    delete process.env.MERQO_METRICS_SECRET;
    const res = await call();
    expect(res.status).toBe(401);
  });

  it.each(['', '?email=not-an-email'])('400 for query "%s"', async (search) => {
    const res = await call(search);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'email required' });
  });

  it('404 when no auth user matches the email', async () => {
    const res = await call('?email=nobody@business.sg');
    expect(res.status).toBe(404);
  });

  it('404 when the user has no stockkit vendor row', async () => {
    tables.vendors = [{ id: 'u2' }];
    const res = await call();
    expect(res.status).toBe(404);
  });

  it('503 when the auth-users read fails', async () => {
    listUsersMock.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const res = await call();
    expect(res.status).toBe(503);
  });

  it('503 when the plan cannot be read', async () => {
    tierMock.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(503);
  });

  it.each(['vendors', 'products', 'stock_movements'] as const)(
    '503 when the %s read fails',
    async (table) => {
      failing.add(table);
      const res = await call();
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'Upstream unavailable' });
    }
  );
});
