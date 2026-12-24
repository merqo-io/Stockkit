import { defineAdmin, type AdminLegacyAction } from '@merqo/ui';

/** What StockKit adds to the staff portal: no sections of its own and no staff actions. */
export const admin = defineAdmin({ kit: 'stockkit', sections: [], capabilities: {} });

/**
 * Names for audit rows no staff capability covers: what vendors and merqo write,
 * and the retired plan and pricing actions that historical rows still carry.
 */
export const LEGACY_ACTIONS: AdminLegacyAction[] = [
  { name: 'archive_product', label: 'Archive product' },
  { name: 'delete_product', label: 'Delete product' },
  { name: 'set_vendor_plan', label: 'Set vendor plan' },
  { name: 'set_pricing', label: 'Set pricing' },
  { name: 'merqo_vendor_provision', label: 'Provisioned by merqo' },
];
