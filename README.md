# StockKit

Public page rules (radius, shadow, hover and motion) are recorded in `DESIGN.md`. The landing follows them, so `DESIGN.md` lists nothing open.

Inventory tracking for small vendors. Vendors sign in, add the products they
stock, log restocks/waste/adjustments against a running on-hand count, and
see stock value and low-stock flags on a dashboard. The landing footer
matches QKit's exactly (`layout="compact"`, single-row wordmark, `a merqo kit` tagline, `© 2026 merqo`, sign-in
link, no bottom CTA band above it), and the page's `BackToTop` button and
"Join the waitlist" CTA size match the cross-kit landing-page parity pass.
The signed-out landing header keeps the same 20px margin on both sides on phones
by using a smaller wordmark and a shorter button label below 400px (see
`src/components/landing/README.md`).
Google OAuth sign-in forces the consent screen
to English (`hl=en`), matching the same fix in PayKit and merqo. The Free
plan's 20-active-product cap is enforced in Postgres against both new
inserts and reactivating a deactivated product, not just in the app layer
(`supabase/migrations/0011_product_limit_rls.sql`,
`0012_product_reactivation_limit.sql`). Display font is Fraunces
(`src/app/layout.tsx`), the shared family face every merqo kit now uses (see
`docs/business/2026-08-13-typography-family-standard.md` in the workspace root
for why); body text is Lato, with the font variable classes on `<html>`. Dark theme is reachable via OS/browser preference
(`ThemeProvider`'s `defaultTheme="system"`) or a manual Light/Dark/System
override in the signed-in dashboard's `@merqo/ui` `AccountMenu` (v0.19.0+) —
no kit-local toggle on the public landing page anymore. Brand theme is
"Reefer Frost" (chilled cyan-teal
primary, frost-grey paper, crate-stamp crimson on destructive/attention
actions) as of 2026-08-19 — see `globals.css`'s own header comment;
`src/lib/brand.ts`'s ImageResponse-generated favicon/apple-touch-icon
carries the same rebrand. `admin_audit`'s coverage now extends past `/admin` (a vendor's own
product archiving is recorded too, via a shared `src/lib/audit.ts`) and
both `admin_audit` and `stock_movements` are append-only at the grant
level (`service_role` can no longer `UPDATE`/`DELETE` either, only
`SELECT`/`INSERT`) — see `docs/DATA-MODEL.md` for the
retention policy.

See `CHANGELOG.md` for what's shipped, including the "Name | Tagline" Title
Case browser-tab title convention shared across every merqo kit, and a fix
restoring card/background contrast in light mode after the Reefer Frost
rebrand had accidentally collapsed them to the same color, plus a later
brightness bump to the (already-correct) dark-mode card.

`package.json` `version` matches the newest CHANGELOG heading; bump both in the release stamp.

A product's detail view is three tabs on every screen size (Log stock, Edit, History), with form errors shown inline under each field; on the Free plan the History tab notes the 10-change cap and that full history is not available yet.

On touch devices (`pointer: coarse`) buttons, inputs, selects and tab triggers
grow to a 44px minimum via `src/app/globals.css`, with a `.tap-area` utility for
small standalone controls. Reduced-motion users get no pulse, spin or dialog
animations, and `/dashboard`, `/admin` and `/mfa` show a page-shaped loading skeleton instead of a
spinner.

Every signed-in dashboard page and its loading skeleton use the shared `PageContainer` from `@merqo/ui`: full width for Overview and Products, form width for Plan and Profile. Reports is full width.

`/dashboard/reports` shows how the value of the vendor's stock moved, what waste and restocking cost, and, on Pro, a stock list as at a date with CSV. It needs migration `0032`.

`/dashboard/qkit` turns on stock deduction for completed QKit orders (off by default), links menu items to products and lists what needs attention. It needs migration `0033` and the `qkit` schema exposed in the hosted project's API settings. The local stack has no `qkit` schema, so there the booths section shows its error state.

The staff `/admin` pages use the shared admin templates from `@merqo/ui`. The overview shows vendors needing a look with the reason, key numbers, recent stock movements and vendor counts by status.

The `/mfa` two-step sign-in form is the shared `MfaForm` from `@merqo/ui` behind a thin local adapter (`src/app/mfa/mfa-form.tsx`) that wires Supabase enrol and verify.

`/legal/terms` and `/legal/privacy` are Server Components that render `LegalPage` from `@merqo/ui`, so the legal text and the Markdown renderer are not sent to the browser.

The stock-history CSV export, its file download and the viewport checks in the dashboard tour and products list use the shared `toCsv`, `downloadCsv` and `useMediaQuery` from `@merqo/ui`.

Archiving a product shows an Undo toast and saves when it closes; the product search has a clear button. The admin console now has a "Back to dashboard" link in its nav, uses the shared page header, and shows flat bordered panels and tiles; a vendor with no waste ratio shows "None" instead of a dash. Signed-in visits to the landing pages no longer return a 500.

The public nav labels a signed-in account with the shared stall name the dashboard shows, read without creating a profile row.

The signed-in account menu on the public landing pages shows the same shared stall name as the dashboard, read without creating a profile row.

The dashboard onboarding tour's "seen" flag is now stamped synchronously
during `dashboard/layout.tsx`'s own server render (`src/lib/tour-prefs.ts`),
not just fire-and-forget from the client — the tour's own nav-link step
could trigger a hard navigation that aborted the client-fired write before
it landed, re-showing the tour every visit. The tour's Products step now
covers restock/waste/adjustment logging explicitly, naming what actually
distinguishes the three (a restock always adds, a waste always
subtracts, an adjustment picks either direction), its first step shows
an example product-row preview (its stock-status pill is the real
`StockStatusIndicator` component now, not a hand-copied color — the
hand copy had drifted into showing the wrong color — see
`../docs/superpowers/specs/2026-08-25-tour-example-badge-drift-fix-design.md`
(workspace root, cross-kit spec)), and its copy no longer uses em dashes.

The Supabase session-refresh middleware also runs on public routes (`refreshPublicRoutes`), so the landing page keeps a signed-in vendor's session instead of rendering signed out once the access token expires. It now covers `/admin` requests, not
just `/dashboard` (it previously skipped cookie-refresh for admin visits).
The dashboard is now built on the shared `@merqo/ui` component package
(v0.24.0, `package.json`; `useAsyncAction`, `Section`, `ImageUploader`, `DashboardTour`,
`TwoColumnSections`, `PricingForm`, `DataTable`, and the composed `AccountMenu`+`DashboardNav`),
matching QKit's migration — see `CHANGELOG.md` for what moved. As of
v0.24.0, `TermsAcceptanceCheckbox` no longer collects a typed legal name
— just the agree checkbox — since a plain ToS/Privacy clickwrap doesn't
need a signatory name for evidentiary strength beyond the existing
acceptance record (see `/legal/accept`'s own README).
The staff `/admin` pages are Server Components that render `@merqo/ui`'s admin
templates. The account
menu's `DashboardNav` wrapper (`src/app/dashboard/dashboard-nav.tsx`) also
passes `@merqo/ui`'s `getSwitchKits('stockkit')` helper (its centralized
`KIT_FAMILY` registry, minus StockKit itself, resolved to each sibling
kit's real `<kit>.merqo.io` domain as of v0.14.1 — v0.14.0 had pointed at
each kit's `-sg.vercel.app` deployment host instead, a different domain
from the shared-session cookie's `.merqo.io` scope) into `@merqo/ui`'s
"Switch products" submenu, letting a signed-in vendor jump to another kit's
dashboard, SSO handles auth, this is pure in-product navigation. A vendor's
plan is a cache of the entitlement merqo pushes to `POST /api/merqo/entitlement`
(`stockkit.vendor_entitlements`, migration `0025`); StockKit holds no price or
plan toggle of its own. A
mechanical comment-hygiene check
runs on every edit, at commit and in CI, flagging change-narration comments and
oversized comment blocks. `pnpm-workspace.yaml`'s `overrides` force-patches
transitive dependency CVEs, both from Next.js's own bundled deps
(`sharp`/`postcss`/`nanoid`) and dev-only tooling (`undici`/`fast-uri`/
`js-yaml`/`brace-expansion`, pulled in via vitest/eslint, `minimatch`, pulled in
via eslint and `@stryker-mutator/core`, `qs`, pulled in via
`@stryker-mutator/core`'s `typed-rest-client`, and
`postcss-selector-parser` (pinned to 7.1.8), pulled in via `@tailwindcss/typography`) — each entry
comments its advisory ID. `.claude/ci-gates.sh deps` (a fail-closed dependency audit) hard-gates
CI; bump the relevant floor here when a new advisory lands rather than
waiting on the upstream package to update.

## Stack

Next.js 16.4.6 (App Router, Turbopack) · TypeScript strict · Tailwind v4 ·
shadcn/ui (new-york) · Supabase (`@supabase/ssr` — auth, Postgres, RLS) ·
React Hook Form · Zod · Vitest 4 · pnpm.

`@merqo/ui` is pinned at v0.93.0: cards are flat with a border and no shadow, and keyboard focus shows a full-strength 2px ring (the landing nav's own Sign in link matches it). Its festive components decorate the signed-in dashboard and the sign-in page during a festival run (see `src/app/dashboard/README.md`). The profile page's Telegram alerts card connects
Telegram, switches low-stock alerts on and off (turning them off needs no link) and shows when the last alert was sent. The theme defines `--warning`, `--gold` and
`--gold-foreground` (light and dark) for the shared `Badge` variants, and the
unit picker's `Command` comes from `@merqo/ui/primitives`, so there is no
local `src/components/ui/`.

`@merqo/ui` bumped to v0.27.0 (2026-09-15), which adds `DashboardTours` — a
route-matched multi-tour router for kits with more than one dashboard-page
tour (QKit's first consumer); purely additive, this kit's own `DashboardTour`
usage is unchanged.

`@merqo/ui` bumped to v0.29.3 (2026-09-16) — a radix-ui lockfile re-resolve
(v0.29.2's caret-range fix alone didn't move a sticky lockfile); no
consumer-facing change.

`@merqo/ui` bumped again to v0.30.0 (2026-09-16). `/legal/terms` now
renders only StockKit's own Annex schedule
(`<LegalPage doc="terms" kit="stockkit" />`), not every sibling kit's —
previously every kit's `/legal/terms` page showed the full multi-kit annex
since none passed kit context. `legal/accept/actions.ts`'s recorded
`doc_sha256` hashes that same scoped content.

`@merqo/ui` bumped to v0.62.1: the shared `AboutMerqo` kit copy is corrected and the shared footer and landing nav links reach 44px tap targets.

Shared UI boundaries are defined per entry module. For exports marked
`"use client"`, Server Components pass serializable data; callbacks and
render functions belong in a client adapter. Do not infer the boundary
from the package name. The admin table adapters own their formatter and
CSV callbacks, and the usage matrix in `../merqo-ui/docs/usage-matrix.md`
records consuming modules.

`@merqo/ui` bumped to v0.32.0 (2026-09-22), for currency. It adds
`ImageUploader`'s `deferUpload` mode (upload on save instead of on pick);
this app doesn't need it, because its only uploader is the profile icon,
which saves the moment an image is picked.

`@merqo/ui` bumped to v0.31.4 (2026-09-22), for its new
`storagePathFromPublicUrl`. Replacing or removing a profile icon now deletes the
old image from storage (`removeReplacedAvatar` in
`src/lib/image-upload-adapter.ts`); before this, every avatar change orphaned one
file, because `ImageUploader` names each upload randomly.

`@merqo/ui` bumped to v0.31.3 (2026-09-22), which stops `resizeToWebp`
mislabelling a PNG as WebP on browsers that cannot encode WebP (it now falls
back to JPEG, so those uploads are no longer oversized). Before that, v0.31.2
(2026-09-19). v0.31.0 replaced the
package-wide `"use client"` banner with per-module directives, so a
plain-data export is a real value inside a Server Component rather than an
opaque client-reference stub — the root cause of the 2026-09-18 RSC
crashes. It also promoted four modules StockKit had been carrying its own
copy of: `safeRedirectPath`, `resizeToWebp`, `BackToTop` and `GoogleMark`.
`SiteFooter` is now a thin adapter over the shared `Footer`, which gained
`showSignIn`/`copyright` props for it. v0.31.2 fixes a latent
`resizeToWebp` bug (a dotless filename yielded the whole name as its
extension) that StockKit's own copy had guarded and the other four kits
had not. `src/lib/image-upload-adapter.ts` stays local — the Storage
bucket and object path are StockKit's own. Which kit uses which shared
export is tracked in `../merqo-ui/docs/usage-matrix.md`.

The public landing is waitlist-only and publishes no pricing; `/login` and `/dashboard` remain reachable directly. Prices appear only on `/dashboard/plan`, which renders the shared `PricingLadder` from merqo's public `GET /api/plans` catalog (fetched with `MERQO_BASE_URL`, authenticated with `MERQO_CUSTOMER_SECRET` as a bearer when set); StockKit stores no price, and shows a "Prices are unavailable right now" note if merqo is unreachable.

`/legal/accept` is the shared `AuthShell` and `AcceptTermsForm` with a ghost Sign out exit; the plan page and the accept page share a local `PageHeader` (eyebrow, display title, muted sentence), mirroring QKit. The profile page uses the same header, flat bordered sections (the shared `Section`), and "Business name" wording, with one filled button ("Save name") and action-specific failure toasts.

Sign-in, sign-up, reset-password and MFA screens use plain sentence-case copy ("Business name" instead of stall/shop). Supabase auth errors go through `authErrorMessage` from `@merqo/ui` (with a context such as `signin` or `update`) to fixed friendly messages; the raw error text is never shown. A weak password on sign-up, reset or profile change-password names the rule it failed (length, missing character types, known breach), and a tap requirements hint sits beside the password label on sign-up, reset and profile. On sign-up the business name is trimmed before it is stored, and its validation error is announced on the field (`aria-invalid` and `aria-describedby`).

## Routes

| Route                 | Who                       | Purpose                                                                                                                                     |
| --------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                   | anyone                    | landing page, "In build" badge, waitlist CTA                                                                                                |
| `/login`              | anyone                    | Supabase email/password + Google OAuth sign-in / sign-up                                                                                    |
| `/reset-password`     | anyone                    | set a new password on a recovery session from `/auth/callback`                                                                              |
| `/auth/confirm`       | anyone                    | continue page for emailed auth links; its button POSTs to `/auth/confirm/verify`, which verifies the token hash                             |
| `/auth/callback`      | anyone                    | exchanges an OAuth/recovery code for a session, then redirects                                                                              |
| `/dashboard`          | vendor (auth)             | inventory value + low/out-of-stock stats                                                                                                    |
| `/dashboard/products` | vendor (auth)             | product list with filter and search; log stock, edit products, view movement history; the empty list has an "Add your first product" button |
| `/dashboard/plan`     | vendor (auth)             | current plan and what it includes                                                                                                           |
| `/admin`              | merqo admin               | platform totals (vendors/products/plan mix), recent cross-vendor stock activity                                                             |
| `/admin/vendors`      | merqo admin               | search, status filter and paging over every vendor, most urgent first                                                                       |
| `/admin/vendors/[id]` | merqo admin               | one vendor: key facts, what needs attention, products, recent stock movements and recent activity, with a link to the full log              |
| `/admin/activity`     | merqo admin               | `admin_audit` viewer with action, vendor and date filters and paging                                                                        |
| `/legal/*`            | anyone / vendor (auth)    | Terms of Service, Privacy Policy, and the accept interstitial for a stale vendor — own README (`src/app/legal/`)                            |
| `/about`              | anyone                    | "Why merqo" page, `@merqo/ui`'s shared `AboutMerqo` component (`v0.25.0`) — own README (`src/app/(public)/about/`)                          |
| `/faq`                | anyone                    | standalone FAQ, `@merqo/ui`'s shared `FaqPage` (`v0.50.1`; the footer's FAQ link is `v0.51.0`) — own README (`src/app/(public)/faq/`)       |
| `/api/merqo/*`        | merqo hub (bearer-secret) | metrics poll, vendor status/activity/stats lookup, vendor provisioning — own README (`src/app/api/merqo/`)                                  |

## Getting started

```bash
pnpm install
cp .env.example .env.local   # then fill in the values below
pnpm dev                     # http://localhost:3000
```

### Environment

Set these in `.env.local` (find them in Supabase → Project Settings → API).
`NEXT_PUBLIC_*` values are inlined at build time — **rebuild after changing them**.

| Var                                       | Notes                                                                                                                                                                                     |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`                | project URL                                                                                                                                                                               |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`    | publishable key (client-safe, respects RLS)                                                                                                                                               |
| `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN`          | shared auth-cookie domain: `.merqo.io` in staging/prod so sign-in is shared with merqo and LoopKit, blank locally (host-only cookies); build-inlined                                      |
| `SUPABASE_SECRET_KEY`                     | server-only; bypasses RLS — used by the `/admin` console's cross-vendor reads/writes (`src/lib/admin-data.ts`)                                                                            |
| `MERQO_METRICS_SECRET`                    | bearer secret gating `GET /api/merqo/{metrics,vendor-status,vendor-activity,vendor-metrics}` — merqo hub is the only caller                                                               |
| `MERQO_PROVISION_SECRET`                  | separate bearer secret gating `POST /api/merqo/vendor-provision` — a leaked metrics secret must not also unlock provisioning                                                              |
| `MERQO_BASE_URL`, `MERQO_CUSTOMER_SECRET` | server-only; merqo calls. Low-stock alerts are not sent unless both are set                                                                                                               |
| `CRON_SECRET`                             | server-only bearer for `GET /api/cron/stock` (the `vercel.json` cron: daily, the most Vercel Hobby allows; a more frequent schedule needs Pro; production only); unset refuses every call |
| `STOCKKIT_SYNC_SECRET`                    | server-only bearer for `POST /api/qkit/sales-sync`, which QKit calls after an order completes; unset refuses every call                                                                   |

### Database

Apply the schema (creates the `stockkit` schema, `vendors`/`products`/
`stock_movements` tables, RLS policies, the `record_stock_movement` /
`sync_vendor_profile` functions, the `admins`/`admin_audit` tables +
`is_admin()` function backing the `/admin` console; later migrations add the
`vendor_entitlements` cache and drop `vendors.plan` and `pricing`):

- **With the Supabase CLI:** `supabase db push`, then keep `src/lib/types.ts`
  in sync by hand (or `supabase gen types typescript --linked`).
- **Without the CLI:** paste each file in `supabase/migrations/`, in filename
  order, into Supabase → SQL Editor → Run. `src/lib/types.ts` is already
  hand-written to match.

Never edit a migration after it has run anywhere; add a new one. Production
only runs each file once, so later edits never reach it. `0022` restores grants
that were added to `0001` after production had already applied it.

`0003_merqo_vendor_profile_sync.sql` assumes the shared `merqo` schema (owned
by the sibling `merqo` repo) already exists in the target project — apply
`0000`-`0002` only against a database that doesn't have it.

Running against local Supabase CLI (`supabase start`): `supabase/config.toml`
exposes the `stockkit` schema to the Data API and enables Google as an
external auth provider — set `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`/
`_SECRET` (see `.env.example`) in your root `.env` for "Continue with
Google" to work locally.

### Staging

`vercel.json` limits git-triggered Vercel builds to `main` and `staging`
(`deploymentEnabled` with `**`, since `*` does not match branch names
containing `/`), so PR and feature-branch pushes no longer build previews and
use up the Hobby plan's daily deployment cap. A push to `staging` (a merged
PR) deploys through Vercel's git integration; there is no deploy hook. For an
ad-hoc preview, run the `vercel` CLI.
`vercel.json` also pins functions to `sin1` (Singapore) so compute stays in
the same region as Supabase.

Vercel `Preview` deployments use the shared staging Supabase project
(`merqo-staging`), not production. The `staging` branch is served at
`stockkit-staging.merqo.io`; after a staging -> main promotion the
`staging sync` workflow fast-forwards it onto `main`'s commit. The
workflow pushes with the `merqo-staging-sync` GitHub App token because a ruleset
limits `staging` pushes to that app. Full
setup, the env model and the rollout checklist live in merqo's
`docs/STAGING.md`. StockKit's `Preview` values:

- `NEXT_PUBLIC_SUPABASE_URL` (team shared), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
  `SUPABASE_SECRET_KEY`: the staging project.
- `MERQO_BASE_URL` (`https://staging.merqo.io`) and `MERQO_CUSTOMER_SECRET`:
  the team shared Preview copies, which hold staging values. `MERQO_BASE_URL`
  is also where `/dashboard/plan` fetches the public plan catalog.
- `MERQO_METRICS_SECRET`, `MERQO_PROVISION_SECRET`: staging-only values,
  never the production ones, matching StockKit's row in the staging
  `merqo.products` (merqo's `supabase/seed/staging-registry.sql`).

Vercel Deployment Protection must be off on this project (it still challenges
a branch-assigned domain).

Load the `stockkit` schema on staging with `scripts/staging-migrate.sh`, after
merqo's and QKit's, not with `supabase db push`: every kit shares one
migration history table and reuses the same version numbers. `0006` drops and
recreates `vendor_avatars_public_read`, so it no longer clashes with merqo's
`0015`. Migration `0028` (prod-only `product_components` drop) is a no-op on staging.
Migration `0029` re-asserts the avatar write policies, the `stock_movements` reason check and the `service_role` ledger grants, so apply it to staging before prod.

#### Migration-bearing PRs: staging first

Before merging a PR that adds a file under `supabase/migrations/`:

1. Apply only the new file(s) to staging, from the PR branch checkout, with
   `STAGING_DB_URL` set to the staging session pooler URI (merqo's
   `docs/STAGING.md`, setup step 2):
   `docker run --rm -e STAGING_DB_URL -v "${PWD}:/repo:ro" postgres:17.6-alpine sh /repo/scripts/staging-migrate.sh supabase/migrations/<new-file>.sql`
2. Check the change end to end on a preview from the `vercel` CLI (PRs no
   longer build one). It uses the staging database and the other apps' staging
   hosts.
3. Merge the PR.
4. Apply the same file to production the usual way (Supabase SQL Editor).

## Scripts

```bash
pnpm dev        # dev server (Turbopack)
pnpm build      # production build
pnpm test       # vitest
pnpm test:mutation # Stryker, advisory; CI runs it on a PR's changed src/lib files
pnpm test:e2e   # playwright smoke + stock flow (no live database)
pnpm typecheck  # tsc --noEmit
pnpm lint       # eslint (shared `@merqo/ui/eslint` preset, see `eslint.config.mjs`)
pnpm check      # prettier --check + eslint + tsc --noEmit + route-logging check
pnpm format     # prettier --write
```

`prepare` (`lefthook install`) runs on `pnpm install` and wires up the git
hooks in `lefthook.yml`. On a clone that used husky it fails until you run
`git config --unset core.hooksPath`, then `pnpm exec lefthook install`.

Tests: `*.dom.test.tsx` for full RTL+jsdom component-render tests,
`*.test.ts`/`*.test.tsx` for logic-only tests — see AGENTS.md. Every
`.dom.test.tsx` file shares `test/setup.ts`'s global RTL `cleanup()`,
jest-dom matchers, and Radix jsdom polyfills instead of repeating them
per file.

Tests that mock Supabase and call a server action import the action module statically, so the `@merqo/ui` barrel loads at collection time and not inside the first test, where a slow cold import could time out and leak into the next test (`products/actions.test.ts`).

## Data model

- `vendors` — one row per auth user (`id` = `auth.users.id`), holds the stall name.
- `products` — belong to a vendor; `on_hand` is a live running balance, `unit_cost_cents`
  (capped at `MAX_MONEY_CENTS`, $10k) and `low_stock_threshold` drive the dashboard's value/alert
  stats.
- `stock_movements` — an append-only ledger (no update/delete RLS policy) of every quantity
  change: `restock`, `waste`, `adjustment`, or the `initial` opening balance recorded when a
  product is first created with a nonzero starting count. Each movement stores a unit cost.
- `vendor_alert_settings`, `stock_alerts`: the low-stock Telegram switch (off by default) and the
  queue of alerts to send.
- `product_cost_changes`: append-only history of each product's unit cost. A restock with a price
  paid moves the product's cost to the weighted average.
- `qkit_item_links`, `qkit_sales_settings`, `qkit_sale_events`, `qkit_sale_shortfalls`: once a
  vendor turns it on, completed QKit orders add `sale` movements (and `sale_reversal` when a
  completion is undone). Migration `0033`; set up on `/dashboard/qkit`.

Authorization is enforced in Postgres via RLS: a vendor only ever sees and mutates their own
`vendors`/`products`/`stock_movements` rows. Every policy wraps `auth.uid()` in a scalar subquery
(`(select auth.uid())`) so Postgres evaluates it once per query instead of once per row. The only
application write path for a stock change is `stockkit.record_stock_movement` (atomic: applies the delta,
rejects a move that would take `on_hand` below zero, and appends the ledger row in one
transaction). See `AGENTS.md` for full conventions.

## Structure

### Contents

- `scripts/staging-migrate.sh`: loads migrations into the shared staging Supabase project with psql (see Staging above).
- `knip.json`: entry points and three justified dependency ignores for `pnpm dlx knip@6.44.2` (dead-code scan, not a dependency); the latest findings are in `docs/meta/2026-10-24-fresh-eyes-sweep.md`.
- `scripts/check-route-logging.mjs` — pre-existing scaffold check that every API route under `src/app/api` uses the `withLogging` wrapper; still guards `src/app/api/health/route.ts`.
- `src/app/error.tsx` + `src/app/not-found.tsx` + `src/app/global-error.tsx` — thin files over `@merqo/ui`'s `ErrorPage`, `NotFound` and `GlobalError` (v0.45.1), with StockKit's copy and colours passed in.
- `src/app/(auth)/login/` — the combined sign-in/sign-up page (`@merqo/ui`'s `LoginForm`: email/password + Google OAuth, forgot password, inline errors) and its `completeSignup` server action (creates the `vendors` row, best-effort registers the vendor into the shared `merqo.vendor_profile` table).
- `src/app/(auth)/reset-password/` — completes a password reset on the recovery session `/auth/callback` establishes.
- `src/app/auth/confirm/` — the page and `verify/` POST handler for emailed auth links verified on this origin (`handleAuthConfirm` from `@merqo/ui/auth`).
- `src/app/auth/callback/` — the `GET` Route Handler both Google OAuth and password-recovery links redirect through; on a successful exchange also self-heals a local `vendors` row for the signed-in user (`ensureVendorRow` from `src/lib/ensure-vendor-row.ts`, upsert + `ignoreDuplicates`; `dashboard/layout.tsx` runs the same self-heal when a vendor arrives via the shared `*.merqo.io` cookie without a row), since Google OAuth sign-in has no `completeSignup`-equivalent step to create one — without it, `markTourSeen`'s update silently no-ops and the onboarding tour re-runs on every dashboard visit.
- `src/app/(public)/` — the public landing page (composed from `src/components/landing/`) + its layout.
- `src/app/api/health/` — the scaffold health-check route (logging-wrapped, used by the Dockerfile healthcheck); untouched.
- `src/app/api/merqo/` — the merqo cutover: `metrics/`, `vendor-status/`, `vendor-provision/`, `vendor-activity/` and `vendor-metrics/`, bearer-secret Route Handlers merqo's hub calls into (own README, and one per route folder).
- `src/app/dashboard/` — the authenticated vendor dashboard: `layout.tsx` (resolves the session + stall name — via `@/lib/vendor-name`'s `resolveVendorName`, reading the shared `merqo.vendor_profile`, not the local `vendors.name` column — + avatar URL, renders `dashboard-nav.tsx` — a thin adapter over `@merqo/ui`'s composed `DashboardNav`+`AccountMenu`, its header now width-constrained by an inner `max-w-7xl` container (as of `@merqo/ui` v0.9.0 — was full-bleed/edge-to-edge and misaligned against the page content below it) — the shared component's own header layout, with inline Overview/Products links and the account dropdown — and `@/components/dashboard-tour`'s onboarding tour), `loading.tsx` (centered spinner shown while this segment or any nested page loads), `(overview)/page.tsx` (stock-value/low/out-of-stock stats, shared `StatTile`), and `products/` (the products workspace — own README).
- `src/app/admin/`, the merqo-team admin console (ported from LoopKit's admin-console pattern): on the shared `@merqo/ui` portal standard: `requireAdmin()`-gated layout and tabs, an overview page (vendor/product/plan totals and recent stock activity), `vendors/` (searchable, filtered, paged list and a page per vendor) and `activity/` (the filtered, paged audit log), own READMEs. Backed by `src/lib/admin.ts`/`admin-data.ts` and migration `0013_stockkit_admin.sql`.
- `src/components/dashboard-tour.tsx` + `tour-steps.ts` — thin adapter over `@merqo/ui`'s `DashboardTour`, which owns the `driver.js` overlay lifecycle (auto-runs once on first login, tracked server-side via `vendors.tour_seen_at`, stamped as soon as the tour starts rather than when it finishes, so a mid-tour refresh can't re-trigger it), replay button, and popover theming (generated at runtime from this app's own CSS custom properties — no local `tour.css`); StockKit supplies step content and routing.
- `src/app/actions/` — server actions shared across routes rather than colocated with a single page (vendor NPS feedback, Get-help support messages) — own README.
- `src/components/ui/` — the shadcn primitives with no shared equivalent (`tabs`, `command`); button, badge, card, dialog, input, label, popover, select, switch and textarea come from `@merqo/ui/primitives` — own README.
- `.claude/` — the Claude Code harness (hook scripts, project skills, harness integrity manifest/verifier) — own README.
- `src/components/landing/` — the landing page's section components (`Hero`, `HowItWorks`, `Benefits`, `Faq`, `Cta`), plus `LedgerCardPreview` (`Hero`'s illustration — a static mock product card, not real data).
- `@merqo/ui`'s `ElevatedCard` (2026-09-16, was StockKit-local) — the lifted-shadow card treatment used on the public auth pages and the landing page's `HowItWorks`/`Benefits` cards (not QKit's perforated "Ticket").
- `src/hooks/use-async-action.ts` — the `pending`-flag-that-always-resets hook shared by every form/action in the app.
- `src/lib/supabase/` — the three Supabase client factories (`client.ts` browser, `server.ts` server + service-role, `middleware.ts` session refresh) plus `env.ts` (fail-fast public env validation).
- `src/lib/{types,schemas,stock}.ts` — the `Database` type mirror of the SQL schema, Zod validation schemas + money-cents helpers, and the shared stock-status (`ok`/`low`/`out`, plus `archived` for inactive products in the products workspace) classification used by both the overview stats and the products workspace.
- `src/lib/brand.ts` + `src/app/icon.tsx` + `src/app/apple-icon.tsx` — the generated favicon/Apple-touch-icon (StockKit's monogram and colours over `@merqo/ui`'s `brandIcon`, no image assets), per `docs/business/2026-07-21-brand-icon-family-standard.md`'s shared cross-kit formula.
- `@merqo/ui`'s `ImageUploader` + `src/lib/image-upload-adapter.ts` — the profile page's avatar uploader (client-side resize to WebP, upload to the `vendor-avatars` Storage bucket via the local `uploadVendorAvatar` adapter).
- `@merqo/ui`'s `SocialLinksFields` — the shared social-link field list (real brand icons via `@icons-pack/react-simple-icons`) and the labeled-icon input group built from it.
- `src/components/layout/site-footer.tsx` — the mandatory footer (compact single row: wordmark, `a merqo kit` tagline, `© 2026 merqo`) per `docs/business/2026-07-21-landing-page-standard.md` §1.5, shared by the public and dashboard layouts.
- `@merqo/ui`'s `Providers` — mounts the theme provider and `sonner`'s `Toaster` in the root layout; no `QueryClientProvider` (this app uses Server Components + Server Actions throughout, per AGENTS.md, so there's no client-side query cache to wire up). Kit-local copies of shared pieces are banned by `merqoNoLocalCopies` in `eslint.config.mjs`; the Supabase, legal-gate, rate-limit and tour modules stay as config-binding wrappers over the shared code.
- `src/proxy.ts` — Next 16's middleware entrypoint; guards `/dashboard` and `/admin` behind a session check.
- `e2e/` — Playwright public smoke, auth-guard, signed-in render smoke and stock-flow specs (own README).
- `supabase/` — `config.toml` (Supabase CLI local-dev config) and
  `migrations/` (the ordered SQL schema history) — own README.

### Connectivity

`src/` is the Next.js app itself; `supabase/migrations/` holds the Postgres schema and RLS
policies it depends on, applied via the Supabase CLI or the SQL Editor. `test/` holds the
API-route logging tests; colocated `src/**/*.test.ts` and `src/**/*.dom.test.tsx` files cover authentication, dashboard behavior, business logic and components. `pnpm test:ci` enforces at least 80% statements, branches, functions and lines.

Source lives in the `merqo-io` GitHub organization (`github.com/merqo-io/stockkit`); `@merqo/ui` installs from `github:merqo-io/merqo-ui`, pinned to the v0.74.1 commit (`f8fe4f8c`).

Products are archived with is_active=false so identity and ledger remain
available. Migration 0018 blocks deletion of products/vendors/accounts with
movement history and records nonzero opening balances in the product insert
transaction. Apply that migration before deploying the corresponding actions.
Pro history and CSV use keyset pagination to avoid silent PostgREST row-cap
truncation; Free history remains limited to ten movements. Migration 0019 removes raw vendor quantity updates and ledger inserts, routing
them through a constrained atomic RPC. See the migration and verification
limits in [the audit report](docs/audits/2026-10-08-stockkit-audit.md).

The unused scaffold dependency `@tanstack/react-query` was removed after source, test and tooling reference checks. Server Components and Server Actions remain the data-fetching model, reducing unused install and maintenance overhead.

The shared UI dependency is pinned to immutable commit 272bf23cfbdf53e50fa6366a65d1d276c1aca4aa, tagged `v0.54.1`, which stops the legal gate caching failed legal-status checks and retries dropped idempotent requests once. Since `v0.32.1`, `Section` title tooltips and default-mode `InfoTooltip`s open on a tap as well as on hover and keyboard focus. Since `v0.32.2` every info icon also takes taps through a 44px touch area on touch devices. Since `v0.32.3` a long tooltip wraps inside the viewport. Since `v0.34.2` the shared action hook treats a Next.js `redirect()` as navigation rather than an error. pnpm 11.10 permits preparation only for that exact locked source URL; update the dependency and its build allowlist together.

Component reuse decisions and preserved behavior are documented in [the cleanup spec](docs/meta/2026-10-10-component-reuse-spec.md). Stock reason labels and password fields are shared locally; product details expose the existing Pro CSV export action.

The AI harness follows Protostar 9.0.2 (formerly templateCentral); `docs/harness.md` describes its gates. Hook commands are anchored on the project directory, and the guard against committing to `main` reads the branch of the directory a command runs in (a strict `&&` chain only by the directories git runs in). The dependency audit is fail-closed, with expiring suppressions only in `.claude/dep-audit-allow.txt`. Findings that predate a gate are recorded in `.claude/gate-baseline.txt`. `docs/meta/templatecentral-adoption-log.md` lists what was adopted. `AGENTS.md` is kept under 200 lines; the file layout and full data model live in `docs/FILE-LAYOUT.md` and `docs/DATA-MODEL.md`.

Line 1 of `AGENTS.md` carries the Protostar schema marker; the plugin version is in `.claude/harness.json`.

## Security headers and MFA

`src/proxy.ts` is the only source of the CSP (`next.config.ts` sets no CSP header; nonce on per-request routes) and `X-Robots-Tag` off production. The admin area requires TOTP MFA; see `src/app/mfa/README.md` and `docs/security/`.

## Database indexes

Every foreign key column is indexed (`supabase/migrations/0023_fk_indexes.sql`), so the RLS policies that filter on `vendor_id` stay index-backed.

## Rate limiting

Signup, feedback, profile saves and `/api/merqo/*` are rate limited through `stockkit.check_rate_limit` (migration 0024, apply before deploy) and `src/lib/rate-limit.ts`. The client IP comes from `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop (never the first). Failed bearer auth on `/api/merqo/*` is logged without the token.

## Dashboard layout

The dashboard layout owns page padding and the root layout sets a `%s | StockKit` title template; the overview links its attention rows to Products. The header is `mb-0`, so the content after it sets the gap with a top margin; a `space-y-*` on the page container does not.

`@merqo/ui` is pinned to v0.74.1 (commit `f8fe4f8`). It supplies `PageHeader`, `StatCard` and `ConfirmDialog`, so StockKit no longer keeps local copies of them.

Source files, copy and the changelog are UTF-8; a regression test in `src/lib/schemas.test.ts` guards against double-encoded characters.

The landing nav now shows an account menu with Sign out for signed-in vendors (see `src/components/landing/README.md`).

`@merqo/ui` bumped to v0.56.0. The public nav's signed-in end is now the shared `LandingAccountNav`.

The root layout mounts `@merqo/ui`'s `AppLinkProvider` with `next/link` (v0.57.0, via `src/components/app-link-provider.tsx`), so shared client components navigate client-side without a `LinkComponent` prop.

`@merqo/ui` bumped to v0.58.0 (`716824ed`). The dashboard account menu label is the vendor stall name through the shared `accountLabel` (blank name falls back to the email local part, then "Account"), so it matches the landing nav.

`@merqo/ui` bumped to v0.59.1 (`94eb4548`). The landing nav passes About and FAQ through `LandingNav`'s `links` prop, which collapses them into a burger menu below `sm`.

Signed out, the landing nav shows "Sign in" as a compact text link (44px tap target) beside "Join the waitlist", so the header fits a 375px screen. Below 360px the wordmark shrinks and the button reads "Join waitlist" so it also fits 320px.

`@merqo/ui` bumped to v0.60.0 (`d9ba206c`). The shared Terms "Fees and billing" section changed and the legal version date was bumped.

Money and time display use `@merqo/ui` (v0.61.1): `formatMoney` for the inventory value ("S$30.00") and `Timestamp` for admin activity, vendor joined dates and movement history, all in Singapore time.

The public landing is a hero showing the Overview screen in a phone frame, a 3-step journey (Count, Restock, Low stock), three FAQ rows and a closing call; its mock-up font sizes are rem or `text-xs` (never below 12px; `.tour-example-label` is 0.75rem) so the vendor text-size adjuster scales them. `CHANGELOG.md` has the entry.

Governance files (`AGENTS.md`, `DESIGN.md`) write kit names in PascalCase and the umbrella brand as lowercase merqo; identifiers, paths and schema names keep their original form.
