import { describe, expect, it } from 'vitest';

import { buildMenu, type ItemLink, type LinkProduct } from './menu';

const product = (id: string, on_hand: number, is_active = true): LinkProduct => ({
  id,
  name: `Product ${id}`,
  unit: 'kg',
  on_hand,
  is_active,
});
const link = (id: string, booth: string, item: string, product_id: string): ItemLink => ({
  id,
  booth_id: booth,
  menu_item_id: item,
  product_id,
  qty_per_sale: 0.5,
});
const booths = [
  {
    id: 'b1',
    name: 'Stall',
    items: [
      { id: 'i1', name: 'Rice' },
      { id: 'i2', name: 'Tea' },
    ],
  },
];

describe('buildMenu', () => {
  it('lists each item with its products and how many it has enough for', () => {
    const { booths: views, orphans } = buildMenu(
      booths,
      [link('l2', 'b1', 'i1', 'p2'), link('l1', 'b1', 'i1', 'p1')],
      [product('p1', 10), product('p2', 2, false)]
    );
    const [rice, tea] = views[0].items;
    expect(rice.links.map((l) => [l.productName, l.archived])).toEqual([
      ['Product p1', false],
      ['Product p2', true],
    ]);
    expect(rice.enough).toBe(4);
    expect(tea).toEqual({ id: 'i2', name: 'Tea', links: [], enough: null });
    expect(orphans).toEqual([]);
  });

  it('sets aside links to a removed item or a deleted booth', () => {
    const { orphans } = buildMenu(
      booths,
      [link('l1', 'b1', 'gone', 'p1'), link('l2', 'b9', 'i1', 'missing')],
      [product('p1', 1)]
    );
    expect(orphans).toMatchObject([
      { id: 'l1', boothName: 'Stall', productName: 'Product p1' },
      { id: 'l2', boothName: null, productName: 'Unknown product' },
    ]);
  });
});
