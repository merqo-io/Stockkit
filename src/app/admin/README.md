# admin

## Purpose

merqo-team internal admin console — the gated layout, shared nav and the
overview screen. Ported from
LoopKit's proven `src/app/admin/` pattern, adapted to StockKit's own
vendors/products/stock_movements domain (no "programs" concept here).

## Contents

- `admin-frame.tsx`: `AdminFrame`, a client wrapper around `@merqo/ui`'s `AdminShell`. Tabs come from `adminTabs(admin)` (the manifest in `src/lib/admin-manifest.ts`); the hub link and account slot come from the layout. `admin-frame.dom.test.tsx` covers it.
- `layout.tsx`: gates every `/admin` route with `requireAdmin()`, links the hub's admin (`merqoBaseUrl()`) and shows the staff email with sign out (the shared `signOutAction`).
- `page.tsx`: the shared `AdminOverview`: vendors needing a look (the first five, with the reason), key numbers, the latest stock movements and vendor counts by status, each linking to the filtered vendor list. Each of its three loads fails on its own.
- `recent-movements.tsx`: the overview's table of the latest movements.
- `vendors/`: the vendor list and vendor page (own README).
- `activity/`: the audit log (own README).
- `loading.tsx`: the Overview outline; each other route has its own.
- `contract.test.ts`: `checkAdminContract` from `@merqo/ui/testing`. The `merqoAdminAccess` lint rule in `eslint.config.mjs` checks every page, layout and server action here.
- `admin-pages.dom.test.tsx`: access checks, URL state, not-found, empty and failed states of the vendor and activity pages, plan labels, the movement list, the note on a full list and the links between them.

## Connectivity

All reads go through `@/lib/admin-data` with the service-role client, after `requireAdmin()`. StockKit declares no staff actions; plans change in merqo.

## Parent

[app](../README.md)

Movement reason labels use `stockMovementReasonLabel` from `@/lib/stock`, including a raw-label fallback for unknown values.

Every page is gated by `requireAdmin()`, which needs `aal2`; a password-only session is redirected to `/mfa`.
