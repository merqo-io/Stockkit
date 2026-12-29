import type { QkitBooth } from '@/lib/qkit-booths';
import { enoughFor } from '@/lib/qkit-sales/enough';

export type ItemLink = {
  id: string;
  booth_id: string;
  menu_item_id: string;
  product_id: string;
  qty_per_sale: number;
};

export type LinkProduct = {
  id: string;
  name: string;
  unit: string;
  on_hand: number;
  is_active: boolean;
};

export type LinkView = {
  id: string;
  productId: string;
  productName: string;
  unit: string;
  archived: boolean;
  qtyPerSale: number;
};

export type ItemView = { id: string; name: string; links: LinkView[]; enough: number | null };
export type BoothView = { id: string; name: string; items: ItemView[] };
/** A link whose booth or menu item is gone; `boothName` is null with the booth. */
export type OrphanView = LinkView & { boothName: string | null };

export const itemKey = (boothId: string, menuItemId: string) =>
  JSON.stringify([boothId, menuItemId]);

/** Joins the vendor's booths to their links, and sets aside links with no item. */
export function buildMenu(
  booths: QkitBooth[],
  links: ItemLink[],
  products: LinkProduct[]
): { booths: BoothView[]; orphans: OrphanView[] } {
  const productById = new Map(products.map((p) => [p.id, p]));
  const byItem = new Map<string, ItemLink[]>();
  for (const link of links) {
    const key = itemKey(link.booth_id, link.menu_item_id);
    byItem.set(key, [...(byItem.get(key) ?? []), link]);
  }

  const view = (link: ItemLink): LinkView => {
    const product = productById.get(link.product_id);
    return {
      id: link.id,
      productId: link.product_id,
      productName: product?.name ?? 'Unknown product',
      unit: product?.unit ?? '',
      archived: product ? !product.is_active : false,
      qtyPerSale: link.qty_per_sale,
    };
  };

  const shown = new Set<string>();
  const boothViews = booths.map((booth) => ({
    id: booth.id,
    name: booth.name,
    items: booth.items.map((item) => {
      const key = itemKey(booth.id, item.id);
      shown.add(key);
      const itemLinks = byItem.get(key) ?? [];
      return {
        id: item.id,
        name: item.name,
        links: itemLinks
          .map(view)
          .sort((a, b) => a.productName.localeCompare(b.productName) || a.id.localeCompare(b.id)),
        enough: enoughFor(
          itemLinks.map((link) => ({
            onHand: productById.get(link.product_id)?.on_hand ?? 0,
            qtyPerSale: link.qty_per_sale,
          }))
        ),
      };
    }),
  }));

  const boothNames = new Map(booths.map((b) => [b.id, b.name]));
  const orphans = links
    .filter((link) => !shown.has(itemKey(link.booth_id, link.menu_item_id)))
    .map((link) => ({ ...view(link), boothName: boothNames.get(link.booth_id) ?? null }));

  return { booths: boothViews, orphans };
}
