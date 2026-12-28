# src/lib

Shared utilities and business logic. `schemas.ts` — Zod schemas for forms
and server actions. Read-only money display comes from `@merqo/ui`'s
`formatMoney` (SGD, "S$12.50"). Editable $-amount fields use
`@merqo/ui`'s `MoneyInput`, which owns the dollars-to-cents parsing, so
this file keeps no input-side money helpers. `unit_cost_cents` fields are
capped at `MAX_MONEY_CENTS` ($10k), matching QKit's fat-finger guard rail;
`stock-cost.ts`, `averageCostCents`: the restock form's preview of the
weighted-average cost, matching `record_stock_movement` (`0030`) with integer
arithmetic;
`types.ts` — hand-maintained DB types mirroring
`supabase/migrations/` (now including `vendors.tour_seen_at` added by
`0008_vendor_tour_seen.sql` for the dashboard onboarding tour, the `vendor_entitlements`
cache added by `0025_vendor_entitlements.sql` (merqo's pushed plan; `vendors.plan`
was dropped by `0026`), the `admins`/`admin_audit`
tables + `is_admin()` function added by `0013_stockkit_admin.sql` for the
merqo-team admin console, and the
`legal_check_state` table added by `0016_legal_check_state.sql` for the
legal-acceptance gate's TTL cache);
`merqo-entitlement-contract.ts`, the wire schema of merqo's entitlement push, copied
verbatim from merqo; `vendor-entitlement.ts`, `readVendorTier`/`readAllVendorTiers`,
the readers of the `vendor_entitlements` cache that apply `resolveTier`;
`admin.ts` — `isAdmin(userId)`/`requireAdmin()`:
the admin-console gate, 404-ing a signed-out or non-admin request via
`notFound()` rather than revealing the route exists; `audit.ts` —
`recordAudit(actorId, action, targetId, detail)`: the one write path into
`admin_audit`, via the service-role client. Best-effort — logs and swallows
an insert failure rather than failing the action it records. Shared by every
mutating action worth reconstructing or disputing later: the admin actions
(none remain in `src/app/admin/`) and
`archiveProduct` in `src/app/dashboard/products/actions.ts`. Archive retains
the product identity and stock ledger; migration 0018 prevents parent deletion
from cascading through existing movement rows. Client initialization and insert
rejections are logged and contained along with returned database errors; `admin-data.ts` —
`platformTotals()`/`recentActivity(limit)`/`vendorOverview()`/`listVendors(state)`/`loadVendor(id)`/`listAudit(state)`:
reads for the admin console via the service-role client. `listVendors` and
`vendorOverview` share one roll-up of products and movements through
`vendor-health.ts`, with the reasons for each status; `listVendors` then
searches, filters and pages in memory. `loadVendor` reads one vendor's rows. `listAudit` pages
`admin_audit` in the database, for every vendor or one, and resolves actors and vendors;
`admin-vendor-rows.ts`: that shared roll-up (`vendorRows`) and the plain-words
reasons (`attentionFor`), also used by the vendor page;
`admin-manifest.ts`: the staff portal manifest and the names of audit actions no
capability covers; `load-failed.ts`: the admin pages' catch, which lets
`notFound` and redirects through;
`vendor-health.ts` — per-vendor triage status
(`attention`/`stuck`/`quiet`/`new`/`healthy`, `VendorStatus`), StockKit's
adaptation of QKit's `admin-vendor-health.ts` pattern to inventory-management
signals instead of orders/booths: `vendorStatus(signals, nowMs)` classifies
one vendor (first match wins — a real waste-ratio anomaly in the trailing
30 days with a minimum 5-movement sample beats a stalled/silent/new/healthy
read), `buildVendorHealth(vendors, products, movements, nowMs)` (with `rollUpMovements`
and `bump` helpers) rolls raw
admin-overview rows into a `Map<vendorId, VendorHealthRow>`, and
`statusRank(status)` gives the sort key `listVendors()` uses. Pure — no DB,
no clock reads of its own — so it's fully unit-tested in isolation
(`vendor-health.test.ts`). Unlike QKit, StockKit has no plan-change
timestamp, so the `stuck` rule gates only on signup age and whether any
product/movement exists at all, never on plan;
`plan.ts` — Free/Pro
entitlement model: `Tier` union type, `Entitlement` interface with
capabilities (`maxActiveProducts`, `movementHistoryLimit`, `csvExport`),
`ENTITLEMENTS` lookup table, `resolveTier(row, now)` (the TS mirror of the SQL
`vendor_is_paid`: paid and not past `valid_until`)
for gating vendor features by plan. `resolvePlanView(plan, entitlement)` holds
the plan page's free-vs-pro branching (card label, `PlanFeature[]` list),
lifted out of the page's JSX so it's unit-testable without rendering a server component. Note
`ENTITLEMENTS.free.maxActiveProducts` is the source of truth for the
active-product cap, mirrored as a hardcoded literal in
`supabase/migrations/0011_product_limit_rls.sql`'s `active_product_cap`
(SQL can't import TypeScript) — change the two together; that one SQL
function is where both the plan rule and the literal live, so the RLS check
and the statement-level cap trigger that share it can't drift apart;
`stock.ts` — stock-status (ok/low/out) and `productStatusFor` (adds `archived` for inactive products)
classification (`stockStatusFor`, boundary-tested in `stock.test.ts`:
`onHand <= 0` is out, `onHand <= lowStockThreshold` is low, otherwise ok);
`ActionResult<T>` comes from `@merqo/ui/kit-api`; `merqo-vendor-feedback.ts` — `submitVendorFeedback`:
hand-written mirror of merqo's cross-schema `submit_vendor_feedback` RPC
contract, generic over the caller's own `Database`/schema; `merqo-support.ts`
— `submitSupportMessage`: hand-written mirror of merqo's cross-schema
`submit_support_message` RPC contract;
`merqoBaseUrl` comes from `@merqo/ui/kit-api`; there is no local copy.

`merqo-auth.ts` — `bearerOk`/`provisionBearerOk`: constant-time bearer
checks against `MERQO_METRICS_SECRET`/`MERQO_PROVISION_SECRET` (two
separate env vars on purpose — a leaked metrics secret shouldn't also
unlock provisioning), gating every `src/app/api/merqo/*` route; ported
verbatim from PayKit; `list-all-users.ts` — `listAllUsers`: paginates
`supabase.auth.admin.listUsers()` (1000/page, a 50-page sanity ceiling) so
`vendor-status`/`vendor-activity`'s email lookup doesn't silently miss a
vendor past the first page; also ported verbatim from PayKit;
`metrics.ts` — `computeStockkitMetrics`: pure aggregation behind
`GET /api/merqo/metrics`, mapping StockKit's inventory domain (vendors/
products/stock_movements) onto merqo's fixed `metricsPayloadSchema` — see
its own header comment for the field-by-field mapping (`revenue_cents_*` is
money spent on `restock` movements, using the product's cost at that moment
when no price was given; `gmv_cents_30d` is a live
on-hand-inventory-value snapshot, `pending_upgrade_requests` is always `0`);
`merqo-vendor-status.ts` — `resolveVendorStatus`: the two-step
email-to-`{active, plan}` resolver behind `GET /api/merqo/vendor-status`,
mirroring QKit and PayKit's own resolver exactly; `merqo-vendor-activity.ts` —
`computeVendorActivity`: pure aggregation behind
`GET /api/merqo/vendor-activity`, reusing `vendor-health.ts`'s
`buildVendorHealth` for the per-vendor triage `status` instead of
duplicating its logic (an empty 30-day waste ratio reads "None", not a dash);
`merqo-vendor-metrics.ts`: the figures behind `GET /api/merqo/vendor-metrics`,
the Singapore 7-day window and the rule that hides the movement count on a plan
with capped history; `supabase/` — browser/server/service
clients, plus `middleware.ts`'s `updateSession`: session refresh/redirect
for both `/dashboard` and `/admin` (see `middleware.test.ts`) — everything
else (landing page, login) is public and skips the auth round-trip.

`brand.ts` — `stockkitIcon(size)`, StockKit's monogram and colours over `@merqo/ui`'s `brandIcon`, consumed by
`src/app/icon.tsx`/`apple-icon.tsx`, per
`docs/business/2026-07-21-brand-icon-family-standard.md`'s shared
formula. `BRAND_STEEL`/`BRAND_PALE` are concrete-hex approximations of
`--primary`/`--primary-foreground` — keep in sync if those tokens change
(currently the "Reefer Frost" theme's `#1f6e78`/`#eef3f2`). The file opts out of
the colour-literal lint rule because `ImageResponse` needs literal colours.
Its `fontFamily` fallback is the Georgia serif stand-in, matching
QKit, now that the app's display font is Fraunces (shared family face,
see `docs/business/2026-08-13-typography-family-standard.md`).

`resizeToWebp` comes from `@merqo/ui` and resizes avatar uploads before the local storage adapter runs.

`image-upload-adapter.ts` — `uploadVendorAvatar`, `@merqo/ui`'s
`ImageUploader.onUpload` adapter for the profile page's avatar uploader:
writes the resized blob to the `vendor-avatars` Storage bucket and
resolves the resulting public URL. Throws (never returns a result object)
on failure, per the package's contract.

`tour-prefs.ts` — `stampTourSeen(supabase, vendorId)`: updates
`vendors.tour_seen_at = now()`. A plain (non-`'use server'`) module so
`src/app/dashboard/layout.tsx` can call it directly during its own server
render — the durable half of the onboarding-tour "stamp on start" fix,
since the client-fired path (`src/app/dashboard/tour-actions.ts`'s
`markTourSeen`, which also delegates here) is fire-and-forget and can be
aborted by a hard navigation before it lands.

`legal-gate.ts` — `checkLegalAcceptance(email)`/`requireCurrentLegalAcceptance(email)`:
the legal-acceptance gate. StockKit owns no acceptance record — merqo does —
so currency is a bearer-authed `GET /api/merqo/legal-status` call (checked
against `@merqo/ui`'s `LEGAL_VERSIONS` via `isLegalCurrent`), cached in the
new `legal_check_state` table (migration `0016`) for a 5-minute TTL,
mirroring merqo's own `vendor_sync_state` throttle. When merqo is unreachable
or answers non-2xx, a cached acceptance under 24 hours old keeps the vendor in.
Otherwise it fails closed: with no such row, or no `MERQO_CUSTOMER_SECRET`,
the answer is "not current". `requireCurrentLegalAcceptance` is the
`redirect('/legal/accept')` companion, called from
`src/app/dashboard/layout.tsx` right after its own `/login` check — StockKit
has no shared `requireVendor`-style gate helper (unlike QKit, LoopKit, PayKit),
so the layout is the one real entry point. `safeRedirectPath` comes from `@merqo/ui` and rejects unsafe redirect targets before legal acceptance redirects.

`vendor-stall-name.ts` — `readVendorStallName(vendorId)`: the same shared
stall name, read-only (service client, no create-on-miss) and null on a
missing row or failed read; backs the public landing nav label.

`vendor-name.ts` — `resolveVendorName(supabase, vendorId, localName)`: the
signed-in vendor's stall name, sourced from the shared
`merqo.vendor_profile.stall_name` via `merqo-vendor-profile.ts`'s
`getOrCreateVendorProfile` (same source of truth `profile/page.tsx` reads),
degrading to `localName` (StockKit's own `vendors.name`) on a merqo hiccup
rather than throwing, since it backs `dashboard/layout.tsx` — every
dashboard page. Used instead of a bare local `vendors.name` read so a
vendor whose stall name only lives in the shared table (set from another
merqo kit, or via Google OAuth sign-in, which never creates a local
`vendors` row) doesn't see a stale/fallback name in the nav.

`pnpm test:mutation` runs Stryker over `src/lib` (`stryker.conf.json`). It is
advisory: no score fails it. Scope a run with `--mutate "src/lib/stock.ts"`.
Only the tests beside `src/lib` run (`vitest.stryker.config.ts`), and
module-level (static) mutants are skipped.
`legal-gate.test.ts` covers the cached and fetched answers and the redirect
to `/legal/accept`.

## Replaced-avatar cleanup

`image-upload-adapter.ts` also exports `removeReplacedAvatar(url)`, a best-effort delete of an avatar image that is no longer referenced. `ImageUploader` writes every upload under a fresh random name, so without it each avatar change left the previous image in storage forever. It checks every public avatar bucket (`booth-images`, `vendor-images`, `vendor-avatars`), because all five merqo apps share one signed-in user and so one `avatar_url`, which may have been set from any of them. It uses `@merqo/ui`'s `storagePathFromPublicUrl`, so an OAuth provider picture (a Google profile photo) is never treated as ours to delete, and it never throws. Each bucket's owner-folder DELETE policy still bounds what a vendor can remove.

Collection reads use read-all-rows.ts with ascending ID cursors until an empty
page. The query factory preserves each caller's filters and RLS session; a
later failure rejects the whole collection. Dashboard pages sort by name after
completion and surface failures through the error boundary. Admin/auth-user
lookup stops with an error rather than success if its safety ceiling is hit.
These live queries do not promise a cross-page transaction snapshot.

Best-effort profile synchronization, tour timestamps and replaced-avatar
cleanup contain rejected operations. Their primary account/profile writes
retain failure reporting; cleanup failure cannot reverse completed work.

`stock.ts` also owns typed stock-movement labels, including opening balances and unknown-reason display fallback.

`nonce-prefixes.ts` lists the routes that get a CSP nonce (the shared `createProxy` in `proxy.ts` builds the policy); `columns.ts` lists the columns each table read selects; `admin.ts` also requires `aal2` in `requireAdmin()`.

`rate-limit.ts` (limits include the Telegram test message and connect link) — `clientIp` (trusted headers only, never the first `x-forwarded-for` hop), `checkLimits` (calls `stockkit.check_rate_limit`, migration 0024; returns allowed, limited or error so callers pick fail-open or fail-closed) and `userAndIpSpecs`. `merqo-auth.ts` also exports `guardMerqoRoute` (rate limit then bearer, with 401 logging).

`alerts/` — sends low-stock Telegram alerts through merqo (own README).

`ensure-vendor-row.ts` — `ensureVendorRow(supabase, knownUser?)`: upserts the
local `vendors` row (`ignoreDuplicates`) for the signed-in user; shared by
`/auth/callback` and `dashboard/layout.tsx` (self-heal for vendors arriving
via the `*.merqo.io` cookie). Logs and swallows errors.

## Auth error copy

Auth error copy and the password policy hint come from `@merqo/ui` (`authErrorMessage`, `PASSWORD_REQUIREMENTS_HINT`); there is no local copy.

`schemas.ts` is UTF-8 and its user-facing messages must keep real characters (em dash, ellipsis); `schemas.test.ts` fails on double-encoded text.

The unused `loginSchema` and `LoginInput` are removed; Supabase enforces the sign-in password rules.

`reports/` — periods, figures and the stock list CSV behind `/dashboard/reports` (own README). `qkit-booths.ts` — the vendor's own `qkit.booths` and their menu items, with a failed read told apart from no booths. `plan.ts` entitlements carry `reportDays`, and `types.ts` mirrors the `0032` functions.

`qkit-sales/` calls the `0033` functions that apply completed QKit orders (own README). `stock.ts` `isVendorMovement` keeps those automatic sales out of health, metrics and activity figures.
