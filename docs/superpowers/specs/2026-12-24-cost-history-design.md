# Cost history

**Status:** Approved for build, 2026-12-24. Migration `0030`. Ships before the value report because cost history cannot be rebuilt later.

## Problem

`stock_movements.unit_cost_cents` is filled only when a restock passes a price. Editing a product's cost leaves no trace, and a restock at a new price does not change the product's cost.

## Design

1. Table `stockkit.product_cost_changes`: `id`, `vendor_id`, `product_id` (both FK ON DELETE CASCADE: a product with movements is already undeletable through `stock_movements`' RESTRICT, and one without has no history worth blocking on), `unit_cost_cents` integer >= 0 (same bound as `products`, so the trigger can never reject a cost the table accepts), `source` in (`baseline`,`created`,`edit`,`restock`), `changed_at timestamptz default clock_timestamp()`. Index `(product_id, changed_at)` and `(vendor_id)`. Append-only: owner SELECT through RLS; no insert/update/delete for `authenticated`; `service_role` SELECT only. Same immutability posture as `stock_movements`.
2. SECURITY DEFINER trigger on `products`: AFTER INSERT writes `created`; AFTER UPDATE when `unit_cost_cents` IS DISTINCT writes `edit`, or `restock` when the change came from the movement function (pass it through a transaction-local setting, reset after use).
3. The migration writes one `baseline` row per existing product at its current cost. Values before a product's first row are estimates everywhere.
4. Every movement stores a cost. `record_stock_movement` keeps its signature. For a restock with a price it stores the price paid; otherwise it stores the product's cost at that moment. `0030` replaces `stockkit.record_initial_stock_movement()` (last defined in `0019`) so the opening movement stores the product's cost.
5. A restock with a price updates the product's cost by weighted average: `round((on_hand*cost + qty*price)/(on_hand+qty))`; when `on_hand` is 0 the new cost is the price. No price, or a price equal to the cost, changes nothing. Waste and adjustment never change the cost.
6. Restock form: the field reads "Price paid per unit" and previews the resulting average cost before saving. SQL is the authority. The preview uses exact scaled-integer arithmetic (not floating point) with half-up rounding, and both sides are tested on the same table of cases, including fractional quantities ending in exactly .5.

## Limits

Cost stays in whole cents, as today, so items costed under a cent per unit (for example per gram) are not supported; vendors should use a larger unit.

## Tests

pgTAP: RLS isolation, immutability, baseline/created/edit/restock rows, average maths incl. zero on-hand, legacy null-cost movements untouched, a product without movements can still be deleted. Add the table to `audit-truncate-privileges`, `core-table-grants` and `db-hygiene` tests. Vitest: form preview.
