# Stock value report

**Status:** Approved for build, 2026-12-24. Migration `0032`. Needs cost history (`0030`).

## Screen

New `/dashboard/reports`, in the nav after Products.

- Period `SegmentedControl`: 30 days, 90 days, 12 months, in the URL.
- `StatTile`s: value now, change over the period, waste cost, restock spend.
- One step-line chart of value per Singapore day, zero baseline, dashed where estimated, with a one-sentence summary and a data table alternative.
- "Stock list as at" date with CSV: product, unit, quantity, unit cost, value, estimated yes/no.
- Note: "An estimate from your own counts and costs. Count your stock before using it for tax or accounts." Never call it tax-ready.
- Empty state until the first movement.

## Plan

Free: 30 days. Pro: 90 days, 12 months and the CSV, shown with `ProLock`. Enforced inside the SQL functions, because a vendor can call them directly. `stockkit.vendor_is_paid(uuid)` is revoked from every client role (`0025`), so `0032` adds `stockkit.my_plan_is_paid()`: SECURITY DEFINER, no arguments, answers for `auth.uid()` only, EXECUTE for `authenticated`. The report functions call that wrapper: a Free caller gets at most 30 days and no `stock_list_as_at`. The plan page lists it.

## Numbers

- Quantity at the end of day D = current `on_hand` minus every movement after D. Anchoring on the live balance keeps older products correct when they have no opening movement.
- Cost on D = latest `product_cost_changes` row at or before the end of D; if none, the earliest row, and the point is estimated.
- Value = sum over all products, archived included, rounded once per day at the end. The overview adds unrounded and rounds when shown; the report rounds each day's total once, the same way. Today's figure must equal the overview's displayed figure when no archived product holds stock, and otherwise exceed it by exactly that stock; the report states when archived stock is included.
- Waste cost = waste quantity x cost stored on the movement; restock spend likewise. Rows with no stored cost use the cost on that day and mark the total as estimated.
- SQL function `stock_value_series(from, to)` and `stock_list_as_at(day)`: SECURITY INVOKER, so RLS scopes them; range capped at 400 days. Computed on read, no snapshots.

## Chart component

`TrendChart` in `@merqo/ui` (does not exist yet; own PR, then a pin bump here): dependency-free SVG, props for points `{date, value, estimated?}`, formatter, step or line, label, summary. Keyboard and touch readout, `role="img"` with summary, visually hidden table, theme tokens only, no animation under reduced motion. Other kits draw their own charts today; moving them is out of scope.

## Tests

pgTAP: replay with restock, waste, cost edit, archive, missing opening movement, SGT day edges, RLS isolation, Free caller refused beyond 30 days. Vitest and DOM tests for the page and Pro gate.
