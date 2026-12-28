import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { listVendorQkitBooths, menuItems } from './qkit-booths';

const requests: URL[] = [];

function client(respond: (url: URL) => Response) {
  return createClient('https://db.test', 'key', {
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        requests.push(url);
        return respond(url);
      },
    },
  });
}

const rows = (...pages: unknown[][]) => {
  let page = 0;
  return () => Response.json(pages[page++] ?? []);
};

beforeEach(() => {
  requests.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('menuItems', () => {
  it('keeps priced and free items that have an id and a name, once each', () => {
    expect(
      menuItems([
        { id: 'a', name: 'Kopi', price_cents: 120 },
        { id: 'b', name: 'Water' },
        { id: 'c', name: 'Free bun', price_cents: 0 },
        { id: 'a', name: 'Kopi O' },
        { id: '', name: 'No id' },
        { id: 'x'.repeat(201), name: 'Long id' },
        { id: 'd' },
        null,
        'text',
      ])
    ).toEqual([
      { id: 'a', name: 'Kopi O' },
      { id: 'b', name: 'Water' },
      { id: 'c', name: 'Free bun' },
    ]);
  });

  it('is empty for a menu that is not a list', () => {
    expect(menuItems({ id: 'a' })).toEqual([]);
    expect(menuItems(null)).toEqual([]);
  });
});

describe('listVendorQkitBooths', () => {
  it('reads only the vendor booths from qkit, oldest first', async () => {
    const result = await listVendorQkitBooths(
      client(
        rows([
          { id: '1', name: 'Newer', menu_items: [], created_at: '2026-02-01T00:00:00Z' },
          { id: '2', name: 'Older', menu_items: null, created_at: '2026-01-01T00:00:00Z' },
        ])
      ),
      'vendor-a'
    );
    expect(result).toEqual({
      ok: true,
      booths: [
        { id: '2', name: 'Older', items: [] },
        { id: '1', name: 'Newer', items: [] },
      ],
    });
    expect(requests[0].pathname).toBe('/rest/v1/booths');
    expect(requests[0].searchParams.get('vendor_id')).toBe('eq.vendor-a');
    expect(requests[1].searchParams.get('id')).toBe('gt.2');
  });

  it('tells a vendor with no booth from a failed read', async () => {
    expect(await listVendorQkitBooths(client(rows([])), 'vendor-a')).toEqual({
      ok: true,
      booths: [],
    });
    const failing = client(() => Response.json({ message: 'no schema' }, { status: 406 }));
    expect(await listVendorQkitBooths(failing, 'vendor-a')).toEqual({ ok: false });
  });
});
