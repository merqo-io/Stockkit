'use client';

import { ToggleRow } from '@merqo/ui';

import { setQkitSales } from './actions';
import { useSave } from './use-save';

export function SalesSwitch({ enabled }: { enabled: boolean }) {
  const { saving, save } = useSave();
  return (
    <ToggleRow
      id="qkit-sales"
      label="Take stock for QKit orders"
      description="Off by default. Only orders completed after you turn it on count; earlier orders are never taken."
      checked={enabled}
      disabled={saving}
      onCheckedChange={(next) =>
        save(
          () => setQkitSales(next),
          next ? 'QKit orders now take stock' : 'QKit orders no longer take stock'
        )
      }
    />
  );
}
