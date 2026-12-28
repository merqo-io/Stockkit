import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createServerClient } from '@/lib/supabase/server';
import { createClient } from '@supabase/supabase-js';
import {
  LIST_LIMIT,
  readAttention,
  summariseAttention,
  UNDO_LIMIT,
  UNLINKED_EVENT_LIMIT,
  type AttentionRows,
} from './attention';

const requests: URL[] = [];

function client(respond: (url: URL) => Response) {
  return createClient('https://db.test', 'key', {
    db: { schema: 'stockkit' },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        requests.push(url);
        return respond(url);
      },
    },
  }) as unknown as Awaited<ReturnType<typeof createServerClient>>;
}

const problem = (n: number) => ({
  event_id: `e${n}`,
  kind: 'completed',
  outcome: 'failed',
  emitted_at: '2026-12-20T00:00:00Z',
});
const soldEvent = (event_id: string, order_id: string | null, at: string, unlinked: unknown) => ({
  event_id,
  order_id,
  emitted_at: at,
  unlinked,
});
const rows = (part: Partial<AttentionRows>): AttentionRows => ({
  unlinked: [],
  undos: [],
  problems: [],
  shortfalls: [],
  cut: { unlinked: false, problems: false, shortfalls: false },
  ...part,
});

beforeEach(() => {
  requests.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('readAttention', () => {
  it('asks for the last 30 days, bounded, without the raw error', async () => {
    const result = await readAttention(
      client(() => Response.json([])),
      'vendor-a',
      new Date('2026-12-31T00:00:00Z')
    );
    expect(result).toEqual(rows({}));
    expect(requests).toHaveLength(4);
    for (const url of requests) {
      expect(url.searchParams.get('vendor_id')).toBe('eq.vendor-a');
      expect(url.searchParams.get('select')).not.toContain('error');
      expect(Number(url.searchParams.get('limit'))).toBeLessThan(1000);
    }
    expect(requests[0].searchParams.get('emitted_at')).toBe('gte.2026-12-01T00:00:00.000Z');
    expect(requests[1].searchParams.get('kind')).toBe('eq.uncompleted');
    expect(requests[3].searchParams.get('reversed_at')).toBe('is.null');
    expect(requests[3].searchParams.get('qkit_sale_events.emitted_at')).toBe(
      'gte.2026-12-01T00:00:00.000Z'
    );
  });

  it('says which lists were cut', async () => {
    const many = Array.from({ length: LIST_LIMIT + 1 }, (_, n) => problem(n));
    const result = await readAttention(
      client((url) =>
        Response.json(url.searchParams.get('select')?.includes('outcome') ? many : [])
      ),
      'vendor-a'
    );
    expect(result?.problems).toHaveLength(LIST_LIMIT);
    expect(result?.cut).toEqual({ unlinked: false, problems: true, shortfalls: false });
    expect(UNLINKED_EVENT_LIMIT).toBeLessThan(1000);
  });

  it('counts a cut list of undos as cut, and leaves out sales it cannot check', async () => {
    const undos = Array.from({ length: UNDO_LIMIT + 1 }, (_, n) => ({
      order_id: `u${n}`,
      emitted_at: '2026-12-20T00:00:00Z',
    }));
    const sales = [
      soldEvent('new', 'o1', '2026-12-21T00:00:00Z', []),
      soldEvent('old', 'o2', '2026-12-19T00:00:00Z', []),
    ];
    const result = await readAttention(
      client((url) => {
        if (url.searchParams.get('kind')) return Response.json(undos);
        return Response.json(url.searchParams.get('unlinked') ? sales : []);
      }),
      'vendor-a'
    );
    expect(result?.undos).toHaveLength(UNDO_LIMIT);
    expect(result?.unlinked.map((e) => e.event_id)).toEqual(['new']);
    expect(result?.cut.unlinked).toBe(true);
  });

  it.each([
    ['a refused read', () => Response.json({ message: 'denied' }, { status: 403 })],
    ['an unexpected shape', () => Response.json([{ nope: true }])],
  ])('is null after %s', async (_name, respond) => {
    expect(await readAttention(client(respond), 'vendor-a')).toBeNull();
  });
});

describe('summariseAttention', () => {
  const booths = [{ id: 'b1', name: 'Stall', items: [{ id: 'i1', name: 'Rice' }] }];
  const line = (menu_item_id: string, qty: number, booth_id = 'b1') => ({
    booth_id,
    menu_item_id,
    qty,
  });
  const sold = rows({
    unlinked: [
      soldEvent('e3', 'o2', '2026-12-22T00:00:00Z', [line('i1', 3), line('gone', 1)]),
      soldEvent('e2', 'o1', '2026-12-21T00:00:00Z', [line('i1', 2)]),
      soldEvent('e1', 'o1', '2026-12-20T00:00:00Z', [line('i1', 2)]),
      soldEvent('e0', null, '2026-12-19T00:00:00Z', [line('x', 1, 'b9')]),
      soldEvent('bad', 'o3', '2026-12-18T00:00:00Z', { not: 'a list' }),
    ],
  });

  it('groups sold items per menu item, counting a redone order once', () => {
    expect(summariseAttention(sold, booths, [], []).unlinked).toMatchObject([
      { itemName: 'Rice', boothName: 'Stall', qty: 5, lastSold: '2026-12-22T00:00:00Z' },
      { itemName: 'An item not on your menu now', boothName: 'Stall', qty: 1 },
      { itemName: 'An item not on your menu now', boothName: 'Unknown booth', qty: 1 },
    ]);
  });

  it('leaves out an undone order, and counts a redone one once', () => {
    const lines = [line('i1', 2)];
    const undone = (order_id: string | null, emitted_at: string) => ({ order_id, emitted_at });
    const result = summariseAttention(
      rows({
        unlinked: [
          soldEvent('redo', 'o2', '2026-12-22T00:00:00Z', lines),
          soldEvent('first', 'o2', '2026-12-20T00:00:00Z', lines),
          soldEvent('gone', 'o1', '2026-12-20T00:00:00Z', lines),
        ],
        undos: [
          undone('o1', '2026-12-21T00:00:00Z'),
          undone('o2', '2026-12-21T00:00:00Z'),
          undone(null, '2026-12-23T00:00:00Z'),
        ],
      }),
      booths,
      [],
      []
    );
    expect(result.unlinked).toMatchObject([{ itemName: 'Rice', qty: 2 }]);
  });

  it('says nothing about the menu when the booths could not be read', () => {
    expect(summariseAttention(sold, null, [], []).unlinked[0]).toMatchObject({
      itemName: 'A menu item',
      boothName: null,
    });
  });

  it('drops an item once it has a link', () => {
    const link = {
      id: 'l1',
      booth_id: 'b1',
      menu_item_id: 'i1',
      product_id: 'p1',
      qty_per_sale: 1,
    };
    expect(
      summariseAttention(sold, booths, [link], []).unlinked.map((row) => row.itemName)
    ).not.toContain('Rice');
  });

  it('words problems and names the products that fell short', () => {
    const result = summariseAttention(
      rows({
        problems: [
          { event_id: 'a', kind: 'completed', outcome: 'no_items', emitted_at: 't' },
          { event_id: 'b', kind: 'completed', outcome: 'failed', emitted_at: 't' },
          { event_id: 'c', kind: 'uncompleted', outcome: 'failed', emitted_at: 't' },
        ],
        shortfalls: [
          { event_id: 'd', product_id: 'p1', qty: 2, qkit_sale_events: { emitted_at: 't' } },
          { event_id: 'd', product_id: 'p9', qty: 1, qkit_sale_events: { emitted_at: 't' } },
        ],
      }),
      [],
      [],
      [{ id: 'p1', name: 'Rice', unit: 'kg', on_hand: 0, is_active: true }]
    );
    expect(result.problems.map((p) => p.message)).toEqual([
      'An order arrived without its list of items, so no stock was taken.',
      'An order could not be counted, so no stock was taken.',
      'An undone order could not be counted, so no stock was put back.',
    ]);
    expect(result.shortfalls).toMatchObject([
      { productName: 'Rice', unit: 'kg', qty: 2 },
      { productName: 'Unknown product', unit: '', qty: 1 },
    ]);
  });
});
