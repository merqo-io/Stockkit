# src/app/dashboard/(overview)

## Purpose

The dashboard's landing page (`/dashboard`) — a route group (no URL
segment) so `page.tsx` renders at the segment above it, keeping this
folder separate from `products/`/`profile/` without adding `/overview` to
the URL.

## Contents

- `page.tsx` — server component (`revalidate = 0`): fetches the vendor's
  active products, computes total inventory value (`on_hand *
unit_cost_cents`, summed, formatted via `@merqo/ui` `formatMoney`, S$), low-stock and
  out-of-stock counts, and an "urgent" list (out-of-stock first, then
  low-stock, capped at 5) linking into `products/`. Shows an empty-state
  card ("Add your first product", linking to the products page) when the vendor has none yet; `page.test.tsx` covers the card at zero products and its absence once a product exists. Both the
  populated and empty-state "Inventory value"/first-product cards carry
  `data-tour="inventory-value"` — step 1's anchor for the dashboard
  onboarding tour (`@/components/dashboard-tour`), since this is the
  first page a vendor lands on. The three stat tiles are `@merqo/ui`'s
  shared `StatTile` inside an `ElevatedCard` (the same pairing as
  the admin overview's `StatCard` and LoopKit's stats page), with `@/lib/utils`'s
  shared `LEDGER_LG_CLASS` type scale on the value instead of each hardcoding its own
  `font-mono text-3xl tabular-nums`, matching `products/product-detail.tsx`
  and `products/product-row.tsx`. The "Needs attention" list's stock-status
  indicator is also the shared `StockStatusIndicator` (`@/components`),
  same as those two.

## Parent

[dashboard](../README.md)

## Boundary and coverage

Active products are read through deterministic ID pagination using the session client, then sorted for presentation. RLS remains the ownership boundary. Read failures surface instead of producing partial stock totals or an empty first-product state; page tests cover the complete-read path.

The product read lists its columns (`PRODUCT_COLUMNS`).

The overview uses `PageHeader` ("Overview"). The Needs attention list shows up to five rows, each deep-linking to `/dashboard/products?product=<id>` (the products page preselects that product), with the footer button reading "View all (N more)" when more exist. Low/out-of-stock tiles show status as a dot, not a coloured numeral.

UI primitives (badge, card, dialog, input, label, select, switch, textarea) and `cn` used here come from `@merqo/ui/primitives`, not local copies.

Buttons here come from `@merqo/ui/primitives` (the shared `Button`), not a local copy.

The page is wrapped in `PageContainer` from `@merqo/ui` at the default `full` width (the dashboard `<main>` caps it at `max-w-7xl`), matching the shared skeleton in `../loading.tsx`.

Completed QKit orders are applied (`syncMyQkitSales`) before the product read; a failure is logged and the page still renders.
