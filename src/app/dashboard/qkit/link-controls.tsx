'use client';

import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@merqo/ui/primitives';
import { useState, type FormEvent } from 'react';

import type { LinkView } from '@/lib/qkit-sales/menu';
import { addQkitLink, removeQkitLink, updateQkitLink } from './actions';
import { useSave } from './use-save';

export type ProductChoice = { id: string; name: string; unit: string };

function QtyInput(props: { id: string; value: string; onChange: (value: string) => void }) {
  return (
    <Input
      id={props.id}
      type="number"
      inputMode="decimal"
      min="0"
      max="1000000"
      step="any"
      required
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      className="w-28 font-mono"
    />
  );
}

/** One linked product. `itemName` keeps the controls' names apart on screen readers. */
export function LinkRow({ link, itemName }: { link: LinkView; itemName: string }) {
  const [qty, setQty] = useState(String(link.qtyPerSale));
  const { saving, save } = useSave();
  const id = `link-${link.id}`;
  const label = `${link.productName} per ${itemName}`;

  function submit(event: FormEvent) {
    event.preventDefault();
    save(() => updateQkitLink({ linkId: link.id, qtyPerSale: Number(qty) }), 'Quantity saved');
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <Label htmlFor={id} className="min-w-0 flex-1 basis-40 break-words">
        {link.productName}
        {link.archived ? ' (archived)' : ''} <span className="sr-only">per {itemName}</span>
      </Label>
      <QtyInput id={id} value={qty} onChange={setQty} />
      <span className="text-muted-foreground text-sm">{link.unit} a sale</span>
      <Button type="submit" variant="outline" disabled={saving} aria-label={`Save ${label}`}>
        Save
      </Button>
      <Button
        type="button"
        variant="ghost"
        disabled={saving}
        aria-label={`Remove ${label}`}
        onClick={() => save(() => removeQkitLink(link.id), 'Link removed')}
      >
        Remove
      </Button>
    </form>
  );
}

export function AddLink(props: {
  boothId: string;
  menuItemId: string;
  itemName: string;
  choices: ProductChoice[];
}) {
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('1');
  const { saving, save } = useSave();
  const id = `add-${props.boothId}-${props.menuItemId}`;
  const unit = props.choices.find((c) => c.id === productId)?.unit;

  if (props.choices.length === 0) return null;

  function submit(event: FormEvent) {
    event.preventDefault();
    save(
      () =>
        addQkitLink({
          boothId: props.boothId,
          menuItemId: props.menuItemId,
          productId,
          qtyPerSale: Number(qty),
        }),
      'Product linked',
      () => setProductId('')
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <Select value={productId} onValueChange={setProductId}>
        <SelectTrigger
          aria-label={`Product to link to ${props.itemName}`}
          className="min-w-0 flex-1 basis-40"
        >
          <SelectValue placeholder="Add a product" />
        </SelectTrigger>
        <SelectContent>
          {props.choices.map((choice) => (
            <SelectItem key={choice.id} value={choice.id}>
              {choice.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Label htmlFor={id} className="sr-only">
        Quantity per sale of {props.itemName}
      </Label>
      <QtyInput id={id} value={qty} onChange={setQty} />
      {unit && <span className="text-muted-foreground text-sm">{unit} a sale</span>}
      <Button
        type="submit"
        variant="outline"
        disabled={saving || !productId}
        aria-label={`Link product to ${props.itemName}`}
      >
        Link
      </Button>
    </form>
  );
}

export function RemoveLink({ linkId, label }: { linkId: string; label: string }) {
  const { saving, save } = useSave();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={saving}
      aria-label={label}
      onClick={() => save(() => removeQkitLink(linkId), 'Link removed')}
    >
      Remove
    </Button>
  );
}
