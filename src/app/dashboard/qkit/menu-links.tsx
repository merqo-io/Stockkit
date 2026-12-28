import { Card, CardContent, CardHeader, CardTitle } from '@merqo/ui/primitives';

import type { BoothView, ItemView, OrphanView } from '@/lib/qkit-sales/menu';
import { AddLink, LinkRow, RemoveLink, type ProductChoice } from './link-controls';

function Item({
  boothId,
  item,
  choices,
}: {
  boothId: string;
  item: ItemView;
  choices: ProductChoice[];
}) {
  const linked = new Set(item.links.map((l) => l.productId));
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-medium break-words">{item.name}</h3>
        <p className="text-muted-foreground text-sm">
          {item.enough === null ? (
            'Not linked'
          ) : (
            <>
              Enough for about <span className="font-mono">{item.enough}</span>
            </>
          )}
        </p>
      </div>
      {item.links.map((link) => (
        // Remounts with the saved quantity after a change.
        <LinkRow key={`${link.id}:${link.qtyPerSale}`} link={link} itemName={item.name} />
      ))}
      <AddLink
        boothId={boothId}
        menuItemId={item.id}
        itemName={item.name}
        choices={choices.filter((c) => !linked.has(c.id))}
      />
    </li>
  );
}

export function Booths({ booths, choices }: { booths: BoothView[]; choices: ProductChoice[] }) {
  return booths.map((booth) => (
    <Card key={booth.id}>
      <CardHeader>
        <CardTitle>
          <h2 className="break-words">{booth.name}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {booth.items.length === 0 ? (
          <p className="text-muted-foreground text-sm">This booth has no menu items yet.</p>
        ) : (
          <ul className="divide-y">
            {booth.items.map((item) => (
              <Item key={item.id} boothId={booth.id} item={item} choices={choices} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  ));
}

export function Orphans({ orphans }: { orphans: OrphanView[] }) {
  if (orphans.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Links to items no longer on your menu</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {orphans.map((link) => (
            <li key={link.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="break-words">
                {link.productName}, <span className="font-mono">{link.qtyPerSale}</span> {link.unit}{' '}
                a sale ({link.boothName ? `item removed from ${link.boothName}` : 'booth deleted'})
              </span>
              <RemoveLink linkId={link.id} label={`Remove the old link to ${link.productName}`} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
