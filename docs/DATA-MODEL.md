# Data model

Moved out of `AGENTS.md` to keep the always-loaded context small. The
rule-like sentences (immutable ledger, stock write paths, RLS-only
access, 5-year retention) are also summarised in `AGENTS.md`.

- `vendors` (id = `auth.users.id`, stall name).
- `products` — belong to a vendor; `on_hand` (numeric, live balance),
  `unit_cost_cents`, `low_stock_threshold`, `is_active`, `alerts_muted`.
- Low-stock alerts (`0031`): `vendor_alert_settings` (per-vendor Telegram
  switch, off by default) and `stock_alerts` (queue and log: `level` `low` or
  `out`, `status` `pending`/`sending`/`sent`/`skipped`/`failed`). Owner SELECT
  only; written by the `products` trigger, `set_stock_alerts` (the vendor) and
  `claim_stock_alerts` / `finish_stock_alert` (service role). At most one
  pending row per product; ok to low or out repeats of a level sent within 12
  hours are skipped, low to out never is. A retry waits 5 minutes. Recovery, archive, mute and switch-off skip the pending row.
- `stock_movements` — append-only ledger (`restock` / `waste` / `adjustment` /
  `initial`, plus the QKit reasons below). No update/delete RLS policy — default-deny keeps it immutable,
  even for the row's own owner.
  Every movement written since `0030` stores `unit_cost_cents`: the price paid
  on a priced restock, otherwise the product's cost at that moment. Older rows
  may be NULL.
- `product_cost_changes` (`0030`): append-only history of `products.unit_cost_cents`,
  `source` one of `baseline` (cost when `0030` ran), `created`, `edit`,
  `restock`. Written only by the `products` trigger; owner SELECT through RLS,
  service role SELECT only. Values before a product's first row are estimates.
  A priced restock sets the product's cost to the weighted average
  `(on_hand*cost + qty*price)/(on_hand+qty)`, rounded half up (the price itself
  when nothing is on hand); waste and adjustment never change it. Costs are
  whole cents, so items worth under a cent per unit need a larger unit.
- Stock value report (`0032`), computed on read with no snapshots. Quantity at
  the end of a Singapore day is `on_hand` minus every later movement; cost is the
  latest `product_cost_changes` row by then, else the earliest (estimated).
  Archived products are counted, and each day's total is rounded once.
  `stock_value_series` and `stock_list_as_at` run as the caller under RLS, and
  call `my_plan_is_paid()` so the Free limit (30 days, no stock list) also holds
  for direct calls.
- Stock changes are written by three `SECURITY DEFINER` functions. Each applies
  the change to `on_hand` and appends the ledger row in one transaction.
  `authenticated` has no `INSERT` on `stock_movements` and no `UPDATE` on
  `on_hand` (`0019`). The service role still holds both (`0022`); no app code
  uses them.
  - `record_stock_movement` (`0030`): the vendor's own restock, waste or
    adjustment; checks `auth.uid()` owns the product and rejects a move below
    zero.
  - `record_initial_stock_movement` (trigger on product insert, `0030`): the
    `initial` row for a non-zero opening balance.
  - `apply_qkit_sales` (`0033`, see below): sales and their reversals. Execute
    is service role only; `sync_my_qkit_sales()` calls it for the signed-in
    vendor and the `apply_all_qkit_sales` procedure for `pg_cron`.
- RLS is on for every `stockkit` table. A vendor reads only their own rows.
  - Vendor-writable, within column grants: `vendors`, `products`,
    `qkit_item_links`; `feedback` is insert only.
  - Vendor read-only: `stock_movements`, `product_cost_changes`,
    `vendor_entitlements`, `vendor_alert_settings`, `stock_alerts`,
    `qkit_sales_settings`, `qkit_sale_events`, `qkit_sale_shortfalls`.
  - `admins` and `admin_audit` are admin-read only; `legal_check_state` and
    `rate_limits` have no policy (service role only).
  - No public read of any `stockkit` table (the vendor avatars storage bucket
    is public).
- Service-role client (`createServiceClient`) uses, which bypass RLS:
  - the merqo server-to-server routes (`src/app/api/merqo/`), including vendor
    provisioning and entitlement writes;
  - QKit sales apply (sync route and daily cron) and alert claim and finish
    (also run after a vendor's own stock or alert-setting change);
  - admin reads (`src/lib/admin-data.ts`, `src/lib/admin-vendor-rows.ts`);
  - `admin_audit` inserts, rate limits and the `legal_check_state` cache;
  - the shared `merqo` stall name read and the Telegram unlink
    (`merqo.vendor_telegram`, where vendors have no write grant).
- `stockkit.sync_vendor_profile` (SECURITY DEFINER) forwards a vendor's stall
  name to the shared `merqo.patch_vendor_profile` RPC, preserving social links on signup — best-effort,
  never blocks or fails signup if it errors.
- `vendor_entitlements` (`0025`): cache of the entitlement merqo pushes to `POST /api/merqo/entitlement`. Own-row select RLS, writes only through the service-role `apply_vendor_entitlement` (newer `issued_at` wins). Paid means tier `paid` and `valid_until` null or in the future (`vendor_is_paid`), which drives `active_product_cap`. `vendors.plan` (`0026`) and `pricing` (`0027`) were dropped. `0028` drops the prod-only `product_components` table, `stock_movements.linked_movement_id` and the `prevent_nested_components` / `record_linked_movement` functions.
- `admins`/`admin_audit` (`0013_stockkit_admin.sql`): platform-operator
  allow-list and audit trail — one row per admin- or vendor-initiated action
  worth reconstructing later (a vendor's own
  `delete_product` — see `recordAudit()` in `src/lib/audit.ts`, shared by
  `src/app/dashboard/products/actions.ts`).
  RLS is admin-read-only; the service-role client can `select`/`insert` on
  both `admin_audit` and `stock_movements` but not `update`/`delete`
  (`0015_audit_immutability.sql`) — neither table is ever updated or deleted
  by the app, so closing that off at the grant level costs nothing and means
  a compromised service-role key still can't rewrite either trail.
  **Retention: keep `admin_audit` and `stock_movements` rows for 5 years**,
  matching IRAS's record-keeping norm for a small Singapore business; no
  archival/purge job exists yet — this is the stated policy so retention
  isn't decided ad hoc later.

## QKit sales (`0033`)

- `stock_movements` gains `order_id` and `reverses_movement_id` (unique) and the
  reasons `sale` and `sale_reversal`, written only by `apply_qkit_sales`. A
  vendor's own stock change still takes `restock`, `waste` or `adjustment`.
  Sales are not vendor activity: health, metrics and activity figures leave them out.
- `qkit_item_links`: booth menu item to product with `qty_per_sale`; vendors
  write their own, and a composite foreign key keeps the product theirs.
- `qkit_sales_settings`: off until `set_qkit_sales(true)`, which stamps
  `enabled_at`. Completions after it count, including an older order moved back
  and completed again.
- `qkit_sale_events`: one row per processed `merqo.kit_events` row, with its
  outcome, unlinked items and any data error.
- `qkit_sale_shortfalls`: what a sale could not take because the count reached
  zero; `reversed_at` clears it when the order is undone.
- Applied by `apply_qkit_sales` (per vendor), `sync_my_qkit_sales()` (the
  signed-in vendor), the daily cron route (one call per enabled vendor) and,
  where `pg_cron` exists, the `apply_all_qkit_sales` procedure every five
  minutes (commits per vendor). All do nothing without `merqo.kit_events`.
