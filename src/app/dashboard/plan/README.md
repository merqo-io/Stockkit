# dashboard/plan

## Purpose

The vendor-facing plan page. It shows the vendor's current plan, what it
includes. merqo owns subscriptions and pricing, so StockKit stores no price: the page fetches merqo's public
`GET /api/plans` catalog (`fetchPlanCatalog` from `@merqo/ui`, base URL from `merqoBaseUrl()` from `@merqo/ui/kit-api`, which reads
`MERQO_BASE_URL`), sending `Authorization: Bearer $MERQO_CUSTOMER_SECRET` when that server-only variable is set (omitted otherwise), and renders the shared `PricingLadder`, highlighting
Pro without Event Pass (it does not cover StockKit). When merqo is
unreachable the page shows the current plan plus a muted "Prices are
unavailable right now" line. Prices appear only here on the vendor dashboard,
never on public pages. The limits shown are display-only; the gates are
enforced by `dashboard/products/actions.ts` and the database.

## Contents

- `page.dom.test.tsx`: covers the ladder, the null-catalog fallback and the
  base-URL resolution with `@merqo/ui` mocked, and asserts that the real
  `PricingLadder` renders the `notice` prop ("Try Pro free for 30 days. Free stays free.")
  above the plans and that the old pilot sentence is absent. The page passes
  `notice` because the shared ladder shows no notice by default.
- `page.tsx`, `PlanPage()` (server, `revalidate = 0`): auth guard, reads the
  vendor's tier from the merqo entitlement cache via `readVendorTier`
  (`@/lib/vendor-entitlement`, failing closed to Free), and hands it to
  `@/lib/plan`'s `resolvePlanView`, which owns the free-vs-pro branching so it
  is unit-testable. The page maps the returned `PlanFeature[]`, wrapping every
  `metric` number in `font-mono`. The "back to Dashboard" nav uses `@merqo/ui`'s
  `BackButton` without a `LinkComponent` override: this is a Server Component,
  and passing `next/link` as a prop would send a function across the Server to
  Client boundary.

## Connectivity

Routed at `PAGE_ROUTES.PLAN` (`/dashboard/plan`) and reachable from
`dashboard-nav.tsx`'s account menu ("Plan"). The cache it reads is filled by
`POST /api/merqo/entitlement` (`src/app/api/merqo/entitlement`).

## Parent

[dashboard](../README.md)

The page sets `metadata.title` "Plan" (rendered through the root `%s | StockKit` template) and relies on the dashboard layout for top padding.

The page heading is `@merqo/ui`'s `PageHeader`.

`loading.tsx` is the form-width skeleton (`PageContainer width="form"`) so the route does not fall back to the full-width skeleton in `../loading.tsx`.
