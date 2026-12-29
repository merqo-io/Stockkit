# QKit sales deduct stock

**Status:** Approved for build, 2026-12-24. StockKit migration `0033` (0030 to 0032 are the three earlier slices), QKit migration `0158` (agreed with the QKit sweep session, which holds 0153 to 0157; must not depend on them).

## Flow

QKit order becomes completed, QKit's trigger writes to `merqo.kit_events`, StockKit applies it to the ledger. This is the documented cross-kit route (merqo architecture v2: a kit reads `merqo.kit_events` inside its own SECURITY DEFINER function). StockKit never reads `qkit.orders`; the event carries what it needs.

## Events (QKit)

- `order_completed` payload gains: `booth_id`, `is_test`, `items: [{menu_item_id, qty}]` (from `qkit.order_item_quantities`), `emitted_at` (`clock_timestamp()`, taken while the order row is locked, so it orders events per order). `order_id` stays; LoopKit only reads that.
- New event `order_uncompleted` with the same payload when status leaves `completed` (vendor moves it back, or cancels an auto-completed order).
- `order_item_quantities(p_items jsonb)` returns `(menu_item_id text, qty int)`, may return a NULL id (filter it out) and ignores options. Only service_role and the owner can execute it, so the trigger function stays SECURITY DEFINER with `search_path = ''`.
- **Failure rule.** Today `emit_order_completed` deliberately lets an emit error propagate, so a failed emit blocks completion. Keep that for the existing `order_completed` emit. Building the new fields, and the whole `order_uncompleted` emit, sit in their own BEGIN/EXCEPTION block that raises a WARNING: on failure the completed event goes out with the old payload, and the order change is never blocked by the new work.
- Trigger becomes AFTER INSERT OR UPDATE OF status (nothing inserts as completed today; this keeps it true later). Start from the newest definition, in `0095`, not `0051`.
- Paths that complete an order: customer collect, vendor sweep, cron auto-clear, vendor advance. Paths that undo it: advance back to ready, cancel of an auto-completed order. All go through the one trigger. Read `status-actions.ts:223` and the `0118` update before building.
- No personal data: no name, phone or note.

## Applying (StockKit)

- Off until the vendor turns it on; only events after that moment count. No backfill.
- `qkit_item_links(id, vendor_id, booth_id, menu_item_id, product_id, qty_per_sale numeric > 0)`, unique on vendor+booth+item+product. Several products per menu item gives a flat recipe. The product must belong to the vendor.
- `qkit_sales_settings(vendor_id PK, enabled, enabled_at)`.
- `qkit_sale_events(event_id PK, vendor_id, order_id, kind, emitted_at, processed_at, unlinked jsonb)`: one row per processed event, so a repeat does nothing.
- `apply_qkit_sales(vendor)` locks per order, takes events in `emitted_at` order, and ignores one older than the last processed for that order. completed: one `sale` movement per linked product. uncompleted: one `sale_reversal` per open `sale` movement, copying its quantity, so a later link change cannot distort it. complete, undo, complete again therefore ends with one net sale. Test orders are recorded and ignored.
- `apply_qkit_sales` locks products in id order, so two orders sharing products cannot deadlock.
- `stock_movements` gains nullable `order_id`, `reverses_movement_id` (unique), and reasons `sale`, `sale_reversal`. The vendor RPC still accepts only restock/waste/adjustment.
- **Counts never go below zero.** A sale larger than the count takes it to zero and records the missing amount in `qkit_sale_shortfalls(event_id, vendor_id, product_id, qty, reversed_at)`, the only home for shortfalls (a count already at zero would need a zero `delta`, which the ledger forbids). A reversal returns only what was taken and stamps `reversed_at`, which clears it from Needs attention.
- A completed event with no `items` (old payload, or the fallback above) is recorded and listed under Needs attention, never guessed.
- The internal reader is SECURITY DEFINER with EXECUTE revoked from PUBLIC, anon and authenticated. `sync_my_qkit_sales()` takes no arguments and uses `auth.uid()`.
- Widening the reasons means dropping and re-adding `stock_movements_reason_check` (last set in `0029`), plus `types.ts`, the display labels in `stock.ts`, and history filters. The vendor-facing Zod enum in `schemas.ts` stays at the three manual reasons. `vendor-health.ts` must leave sales out of its waste share; `vendor-activity` and `metrics` routes must count vendor actions only, so automatic sales do not look like activity.
- A failure in one order is recorded and does not stop the others, and can never affect the QKit order.
- **When it runs** (Vercel is on Hobby, so no five-minute Vercel cron). A SQL-only `pg_cron` job every five minutes applies sales for all enabled vendors, scheduled only where `pg_cron` is available (pattern: merqo `0037`, qkit `0097`); no HTTP from the database. Alerts caused by sales need HTTP: QKit calls a StockKit route from `after()` once an order completes, which applies and sends for that vendor. The daily `/api/cron/stock` is the safety net for both. A failed or missing call never affects the QKit order. Also runs for the signed-in vendor when they open the overview or products page (`sync_my_qkit_sales()`, own data only).

## Limited-stock link

QKit's sold-out limit is a cap on this service's sales, not a count of what is on the shelf. StockKit never writes it: QKit already subtracts today's orders from it, so copying the count would subtract twice. StockKit's link screen shows "Enough for about N" per menu item: the smallest `floor(on_hand / qty_per_sale)` across its products. The vendor sets the limit in QKit.

## Screens (@merqo/ui)

`/dashboard/qkit`: switch, booths and menu items with their linked products and quantity per sale, "Enough for about N", and a "Needs attention" list (sold items with no link, sales larger than the count). Menu items are read from the vendor's own `qkit.booths`, copying LoopKit's `src/lib/qkit-booths.ts` (own-vendor select policy in QKit `0003`; `qkit` must be an exposed schema on the hosted project, which LoopKit already relies on; add it to local `config.toml`). A duplicated booth has a new id, so its items show as unlinked. Movement history labels the new reasons. Vendors with no QKit booth see an empty state.

## Out of scope

Options and modifiers, nested recipes, unit conversion, setting QKit's limit automatically.

## Tests

StockKit CI has no merqo schema: stage the pinned merqo migrations as LoopKit's `ci.yml:201-214` does.
pgTAP both sides: duplicate, out-of-order, undo, redo, shortfall, link change before undo, test order, other vendor's product, disabled vendor. LoopKit's stamp claim still works with the wider payload.

## Build notes (slice 1: database and server)

Where these differ from the text above, they win.

- "Only events after that moment count" is per completion: an order moved back and completed again after enabling does count.
- The `pg_cron` job calls a procedure that commits after each vendor. The daily route lists enabled vendors and applies them one by one within a time budget.
- The event scan is an anti-join on `qkit_sale_events`, never a time cursor, bounded by `enabled_at`, a 30-day lookback and a batch of 200 per vendor. Runs are serialised per vendor by a transaction advisory lock (try variant, so a busy vendor is skipped).
- `qkit_sale_events` also records `outcome` (`applied`, `stale`, `duplicate`, `test`, `no_items`, `failed`) and `error`. Data errors are recorded; transient errors leave the event unprocessed.
- A completed order that already has an open sale or shortfall is `duplicate` and takes nothing.
- Item links enforce product ownership with a composite foreign key. The sales switch changes only through `set_qkit_sales(boolean)`.

## Build notes (slice 2: screen and sync route)

- `qkit` is not added to the local `supabase/config.toml`: PostgREST cannot load its schema cache when an exposed schema does not exist, and neither CI nor a local stack has one. The hosted project must expose it.
- `POST /api/qkit/sales-sync` takes `Authorization: Bearer $STOCKKIT_SYNC_SECRET` and `{"vendor_id"}`, answers 202 and then applies and sends.
- "Sold without a link" counts each order once, skips orders since undone, and hides an item as soon as it has any link. Stock is not taken for those past sales.
