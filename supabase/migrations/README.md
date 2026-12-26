# migrations

## Purpose

The ordered, append-only SQL schema history for the `stockkit` Postgres
schema — every table, RLS policy, SECURITY DEFINER/INVOKER RPC, trigger, and
grant that defines StockKit's data model and its Postgres-enforced
authorization. Applied in filename order via the Supabase CLI; nothing here
is ever edited after landing — a later migration corrects an earlier one.

## Contents

23 files, `0000` through `0022`. Descriptions below preserve each historical migration's original behavior; the current write boundary is defined by `0019` and helper scoping by `0020`.

- **`0000_create_stockkit_schema.sql`** creates the `stockkit` schema and
  grants `USAGE` to `anon`/`authenticated`/`service_role`.
- **`0001_initial_schema.sql`** creates `vendors` (one row per auth user),
  `products` (a vendor's stocked items — name, unit, unit cost, on-hand
  quantity, low-stock threshold, active flag), and `stock_movements` (an
  append-only ledger of every quantity change: restock, waste, adjustment, or
  the initial opening balance). Adds the `updated_at` trigger on `products`,
  enables RLS on all three tables, and adds the baseline policies:
  vendor-owns-own-row for `vendors` (no public read — this data never needs
  to be public), `products_vendor_all` (`FOR ALL`, scoped both by `USING` and
  `WITH CHECK` so a product can't be re-pointed at a foreign `vendor_id`),
  and `stock_movements_vendor_select`/`_insert` — deliberately **no**
  update/delete policy, so default-deny keeps the ledger an immutable audit
  trail even for its own owner.
- **`0002_record_stock_movement.sql`** adds
  `stockkit.record_stock_movement` — the one write path for a stock change.
  Atomically applies a signed `delta` to a product's `on_hand`, rejects a
  move that would take it below zero, and appends the corresponding
  `stock_movements` row, all inside one function body (one implicit
  transaction, so a rejection rolls back the whole call). `SECURITY INVOKER`
  deliberately, not `DEFINER` — the caller is always the authenticated
  vendor acting on their own data, so RLS already does the authorization.
- **`0003_merqo_vendor_profile_sync.sql`** adds
  `stockkit.sync_vendor_profile` — a thin, `SECURITY DEFINER` wrapper that
  forwards a vendor's stall name to the shared `merqo.upsert_vendor_profile`
  RPC (defined in the sibling `merqo` project's
  `supabase/migrations/0009_vendor_profile.sql`), registering the vendor
  into the cross-kit `merqo.vendor_profile` table. Called best-effort from
  the signup flow; never blocks or fails a signup if the shared write fails.
- **`0004_feedback.sql`** adds `stockkit.feedback` (vendor NPS score +
  optional free-text message, submitted via `FeedbackForm`). RLS: a vendor
  may insert only their own row (`vendor_id = auth.uid()`); no select/update/
  delete policy for anyone.
- **`0005_vendor_feedback_backfill.sql`** backfills existing local feedback
  rows into the shared `merqo.vendor_feedback` table (merqo migration 0011),
  guarded to avoid failures when the shared schema is absent (e.g., in
  StockKit's standalone `supabase start` environment).
- **`0006_vendor_avatars_bucket.sql`** creates the public-read
  `vendor-avatars` Storage bucket (5MB limit, JPEG/PNG/WebP only) for the
  profile page's avatar upload, with RLS on `storage.objects` scoped to each
  vendor's own `{auth.uid()}/...` path for insert/update/delete. Each policy is dropped before it is created,
  because merqo's `0015` creates `vendor_avatars_public_read` in the shared
  `storage.objects`; the bucket insert is `ON CONFLICT DO NOTHING`.
- **`0007_rls_select_auth_uid.sql`** retrofits every `stockkit`-schema RLS
  policy (`vendors`/`products`/`stock_movements`/`feedback`) to wrap
  `auth.uid()` in a scalar subquery (`(select auth.uid())`), matching
  QKit's own retrofit (`0039_rls_select_auth_uid.sql`) — the bare form gets
  re-evaluated once per row instead of once per query. Row-level isolation
  is unchanged; the `storage.objects` avatar policies from `0006` are
  deliberately out of scope (same reasoning as QKit's).
- **`0008_vendor_tour_seen.sql`** adds `vendors.tour_seen_at TIMESTAMPTZ`,
  stamped by `markTourSeen` (`src/app/dashboard/tour-actions.ts`) when a
  vendor finishes or skips the dashboard onboarding tour, so it auto-runs
  only on first login. No RLS policy change — `vendors_self_update` already
  covers it.
- **`0009_vendor_plan.sql`** adds `vendors.plan TEXT` (values: 'free' or
  'pro'), defaulting to 'free' so every existing vendor stays on the Free
  tier until manually upgraded. No self-serve billing yet (see
  `docs/business/2026-07-30-cross-kit-pricing-and-billing-plan.md`). No RLS
  policy change — `vendors_self_update` already covers it. That last
  sentence was the bug `0010` fixes: covering the _row_ is not the same as
  covering the _column_.
- **`0010_vendor_plan_grants.sql`** (security) closes plan self-escalation.
  `0001` granted `authenticated` table-level INSERT/UPDATE on `vendors`, and
  the `vendors_self_*` policies only check row ownership, never which
  columns are written — so any signed-in vendor could
  `from('vendors').update({ plan: 'pro' })` from browser devtools and
  self-grant Pro. Replaces both table-level grants with **column-level**
  ones (`UPDATE (id, name, tour_seen_at)`, `INSERT (id, name)`), which is
  the only construct that actually restricts a column: Postgres cannot carve
  a column out of a table-level grant, so `REVOKE UPDATE (plan)` on top of
  one is a silent no-op (the same trap QKit fell into and fixed in its
  `0042_grant_and_enum_fixes.sql`). `plan` is now writable only by
  `service_role`, i.e. by an admin granting Pro manually. Also adds the
  missing `WITH CHECK` to `vendors_self_update` — `id` has to stay in the
  UPDATE column list because PostgREST compiles `completeSignup`'s
  `.upsert({ id, name })` into `ON CONFLICT (id) DO UPDATE SET id = ...`,
  and the `WITH CHECK` is what stops that grant being usable to re-point a
  row at another auth user.
- **`0011_product_limit_rls.sql`** (security) moves the Free plan's
  20-active-product cap into Postgres. It previously lived only in the
  `saveProduct` server action, which a direct browser-side
  `from('products').insert(...)` skips entirely. Splits the `FOR ALL`
  `products_vendor_all` policy into per-command
  `products_vendor_select`/`_update`/`_delete` (verbatim, `_update` keeps its
  `WITH CHECK`) plus a new `products_vendor_insert` gated on
  `stockkit.can_create_product(uuid)` — a `SECURITY DEFINER STABLE` function
  (definer rights avoid "infinite recursion detected in policy" when reading
  `products` from inside a `products` policy) that passes when the vendor is
  on Pro or is under their cap. Enforcement is deliberately **two-layered**,
  because an RLS `WITH CHECK` alone cannot hold an aggregate cap: it runs per
  row against the statement's own snapshot, so rows inserted earlier in the
  same statement are invisible to a later row's check and one 30-row
  `insert` passes 30 times over. The guarantee is therefore the
  `products_enforce_active_cap` trigger — an `AFTER INSERT`,
  `FOR EACH STATEMENT` trigger with a transition table
  (`REFERENCING NEW TABLE AS inserted_rows`) running
  `stockkit.enforce_product_limit()`, which recounts each affected vendor's
  real post-statement total once per statement and raises `42501` (the same
  SQLSTATE the RLS layer raises) if it is over. It takes a per-vendor
  `pg_advisory_xact_lock` before recounting, which also closes the
  concurrent-statement variant of the bypass; vendors are locked in sorted
  order so multi-vendor batches can't deadlock. The policy check is kept in
  front of it purely as a fast path for the ordinary single-row insert. Both
  the plan rule and the literal 20 live in one place,
  `stockkit.active_product_cap(uuid)`; the 20 mirrors
  `ENTITLEMENTS.free.maxActiveProducts` in `src/lib/plan.ts`, which stays the
  source of truth; SQL can't import it, so change the two together. Finally,
  it fixes the EXECUTE grants: functions default to `PUBLIC` and `stockkit`
  is PostgREST-exposed, so `can_create_product` was a live
  `POST /rest/v1/rpc/can_create_product` oracle for any vendor's plan and cap
  status. It is now revoked from `PUBLIC` and granted only to
  `authenticated` (which genuinely needs it — an RLS policy expression runs
  as the querying role); `active_product_cap` and `enforce_product_limit`
  are revoked and granted to no one, reachable only from inside the
  `SECURITY DEFINER` bodies and the trigger machinery respectively. Mirrors
  QKit's `0003_plans_and_booth_limit.sql`, which still has the multi-row hole
  this closes.
- **`0012_product_reactivation_limit.sql`** (security) closes the
  reactivation half of the cap bypass `0011`'s own comment flagged and
  deliberately left open: create 20 active, deactivate one, insert a
  replacement (back to 20 active + 1 inactive), then reactivate the
  deactivated one — 21 active, repeatable without limit. `saveProduct`'s
  update branch had **no app-level check at all** on this path, so this
  migration is the only enforcement, not a backstop. Same two-layer shape as
  `0011`, adapted for `UPDATE`: a `BEFORE UPDATE FOR EACH ROW` trigger
  (`stockkit.enforce_reactivation_limit_row`) rejects the ordinary
  one-row reactivation immediately by comparing `OLD.is_active`/
  `NEW.is_active` directly (something a plain RLS `WITH CHECK` can't do,
  since it only ever sees the proposed new row — it can't tell "this row
  was already active" apart from "this row is being reactivated", and the
  former must never be blocked just because the vendor is at cap on other
  rows). That row-level trigger turns out to already catch a batched
  `update ... where not is_active` too — unlike RLS's `WITH CHECK`
  (evaluated per row against one fixed statement-wide snapshot, the
  mechanism `0011` documented as blind to a batched `INSERT`), a row-level
  trigger runs live SQL and Postgres advances the command counter between
  rows of the same statement, so a later row's trigger sees the earlier
  rows' already-applied changes (confirmed against a real Postgres in
  `supabase/tests/rls.test.sql`). The `AFTER UPDATE FOR EACH STATEMENT`
  trigger (`stockkit.enforce_reactivation_limit_statement`) with both
  `REFERENCING OLD TABLE` and `NEW TABLE` transition tables — which joins
  them to find just the rows that actually flipped false→true and recounts
  each affected vendor's real post-statement total — is there as a
  backstop against what the row-level trigger genuinely can't see: two
  separate sessions each reactivating one product concurrently, the same
  race `0011`'s insert-side per-vendor advisory lock closes. Deliberately a
  separate function/trigger pair from `0011`'s rather than a shared one:
  migrations are append-only here, and the two transition-table names can't
  share a `REFERENCING` clause across an `INSERT` trigger and an `UPDATE`
  trigger without coupling two independently-reasoned-about migrations
  together. `src/app/dashboard/products/actions.ts`'s `saveProduct` also
  gained a matching app-level check (fetch the existing row, and only
  cap-check when it was inactive) as the fast, friendly-error first line of
  defence — same relationship `0011`'s RLS layer has to its own trigger.
- **`0013_stockkit_admin.sql`** adds the merqo-team admin console's backing
  schema: `stockkit.admins` (allow-list, `user_id` PK referencing
  `auth.users`), `stockkit.is_admin(uuid)` (`SECURITY DEFINER`, pinned
  `search_path`, the membership predicate the RLS policies below call), and
  `stockkit.admin_audit` (append-only log of admin actions — `admin_id`,
  `action`, `target_id`, `detail jsonb`). RLS on both: SELECT-only, gated by
  `is_admin()`; no INSERT policy on either, since admin writes go through the
  service-role client (`src/app/admin/actions.ts`), not a direct client
  insert. Mirrors LoopKit's `0003_loopkit_admin.sql` in shape, adapted to
  this repo's own `(select auth.uid())` policy convention (`0007`) rather
  than LoopKit's bare form. No self-elevate UI — bootstrap the first admin
  by hand: `INSERT INTO stockkit.admins (user_id) VALUES ('<id>');`.
- **`0014_stockkit_pricing.sql`** adds `stockkit.pricing`, a single-row
  table (`id` pinned to 1 via a `CHECK` constraint, same pattern as
  `admins`/`admin_audit`'s explicit-`GRANT` convention) holding the live
  Pro monthly price. Seeded directly at $19.99/mo (`monthly_cents = 1999`)
  — no migration from the old $14 hardcoded constant, since the table
  didn't exist with a $14 value to migrate from. RLS: a public-SELECT
  policy (prices aren't secret, and this keeps the vendor plan page's read
  simple) and deliberately **no write policy at all** — every price change
  goes through the service-role `setPricing` admin action
  (`src/app/admin/actions.ts`), not a direct client write. Mirrors QKit's
  `qkit.pricing` (`0010_monetization.sql`) minus the `event_pass_cents`
  column StockKit doesn't need.
- **`0015_audit_immutability.sql`** (security) closes the one actor RLS
  can't constrain: `service_role` carries BYPASSRLS, so the RLS-based
  "no UPDATE/DELETE policy" guarantee that keeps `admin_audit` (`0013`) and
  `stock_movements` (`0001`) append-only for `authenticated`/`anon` was a
  no-op against anyone holding the service-role key. `REVOKE UPDATE, DELETE
... FROM service_role` on both tables closes it at the grant level, which
  (unlike RLS) does bind service_role. SELECT/INSERT stay granted — the real
  write paths, `recordAudit` (`src/lib/audit.ts`) and
  `stockkit.record_stock_movement` (`0002`), only ever insert. Verified
  first that nothing in the app updates or deletes a `stock_movements` row;
  a product/vendor delete still cascades that row away via the existing FK
  (`0001`), unaffected since the cascade runs as the deleting session's own
  role, never as `service_role`.
- **`0016_legal_check_state.sql`** adds `stockkit.legal_check_state`, a local
  TTL cache (5 min) for "has this email's terms/privacy acceptance been
  confirmed current recently?". StockKit does not own the acceptance
  record — merqo does — so `src/lib/legal-gate.ts`'s `checkLegalAcceptance`
  calls merqo's `GET /api/merqo/legal-status` and caches the answer here,
  mirroring merqo's own `vendor_sync_state` throttle pattern.
  Service-role-only: RLS on, zero policies, explicit
  `GRANT SELECT, INSERT, UPDATE` to `service_role` only — same shape as
  `admin_audit`/`0015`'s other service-role-only tables. Ports QKit's
  `0084_legal_check_state.sql`/LoopKit's `0043`/PayKit's `0015` verbatim,
  renumbered for this schema's own history.

- **`0017_movement_product_ownership.sql`** requires a movement's referenced product to belong to the authenticated vendor as well as the movement row itself. Adds no columns or RPC signatures. Apply before relying on cross-vendor ledger reference isolation.

- **`0018_ledger_retention_and_opening_balance.sql`** changes ledger ancestry to restricted deletion, creates opening movements transactionally and prevents duplicate initial rows. Archive products instead of deleting their audit history.

- **`0030_cost_history.sql`** adds `product_cost_changes` (append-only cost history, filled by a `products` trigger, one `baseline` row per existing product), makes `record_stock_movement` and the opening-balance trigger store a cost on every new movement, and averages the product cost on a priced restock. Additive; existing movements keep their cost, including NULL. Its header carries the rollback steps. Apply by hand (staging, then prod) before deploying the form that previews the average. `cost-history.test.sql` covers it.

- **`0031_low_stock_alerts.sql`** adds `products.alerts_muted`, `vendor_alert_settings`, `stock_alerts`, the `products` trigger that queues an alert when a level gets worse, `set_stock_alerts` (authenticated), and `claim_stock_alerts` / `finish_stock_alert` (service role). The 12-hour cooldown, 5-minute retry delay, 10-minute reclaim and 5-attempt limit live in these functions, and its header states the lock order they keep. Additive and off by default. Paste the whole file at once, staging then prod, before deploying the code. Its header carries the rollback steps. `low-stock-alerts.test.sql` covers it.

- **`0032_stock_value_report.sql`** adds the report functions `stock_value_series(from, to)` and `stock_list_as_at(day)` (SECURITY INVOKER, range capped at 400 days), `my_plan_is_paid()` (SECURITY DEFINER, answers for `auth.uid()` only) and an index on `stock_movements (vendor_id, created_at)`. A Free caller gets the last 30 days and no stock list. Read-only; its header carries the rollback steps. Apply by hand after `0031` (staging, then prod) before the code ships. `stock-value-report.test.sql` covers it.

## Connectivity

Applied via the Supabase CLI (`supabase db push`/`db reset`) against the
local or hosted Postgres instance, or pasted directly into the Supabase SQL
Editor in order. `src/lib/types.ts` is a hand-maintained mirror of the
resulting schema and must be kept in sync by hand after any migration lands.
`0003` assumes `merqo.vendor_profile` and `merqo.upsert_vendor_profile`
already exist in the shared project (they're owned by the sibling `merqo`
repo, not this one) — applying StockKit's migrations to a fresh database
that lacks the `merqo` schema will fail on `0003` alone; `0000`-`0002` are
self-contained.

## Restored core table grants

`0021_audit_truncate_privileges.sql` revokes `TRUNCATE` on `admin_audit` and `stock_movements` from the service role. `0022_restore_core_table_grants.sql` restates the net grants on `vendors`, `products` and `stock_movements`. Production ran `0001` before its table grants were added to that file, so neither `service_role` nor `authenticated` held them there. The migration grants only what `0001` intended after `0010`, `0015`, `0019` and `0021` narrowed it; `core-table-grants.test.sql` checks the result.

- `0023_fk_indexes.sql` indexes every foreign key column the Supabase advisor flagged as unindexed, including `products.vendor_id` and `stock_movements.vendor_id`, which every RLS policy filters on.

## Parent

[supabase](../README.md)

Migration 0019 removes authenticated direct ledger INSERT and quantity/identity
UPDATE privileges. Metadata edit/archive stays column-granted and RLS-scoped.
The stock movement RPC uses definer rights with an explicit auth.uid ownership
check, row lock, validation and atomic ledger insertion. Its signature is
unchanged. The opening trigger uses definer rights after product INSERT RLS.
stock-write-boundary.test.sql covers raw-write denial, permitted metadata,
cross-owner/anonymous RPC denial, validation and rollback on ledger failure.
These SQL regressions have not been executed in this audit environment.

## Current helper authorization

0020_scoped_profile_and_cap_helpers.sql replaces the active legacy signup synchronization body with a name-only shared-profile patch, preserving social links. The entitlement helper answers only for the current vendor or service role; anonymous execution is revoked. Historical migrations remain unchanged. profile-sync-scope.test.sql checks both boundaries and explicitly skips its two shared-profile assertions only when a standalone StockKit database lacks merqo.

## Scoped administration predicates

The latest migration limits `is_admin(uuid)` to the signed-in user or trusted service-role administration. Anonymous and foreign-user membership probing is denied; existing self-scoped RLS policies retain their behavior.

## Rate limiter

0024_rate_limits.sql adds `stockkit.rate_limits` (RLS on, no policies, service-role only) and `stockkit.check_rate_limit(key, limit, window_seconds)`, a security-definer fixed-window counter that also deletes windows older than a day on about 2% of calls. Execute is revoked from public, anon and authenticated. Apply it by hand (staging, then prod) before deploying code that calls it: signup, feedback and profile saves fail closed without it. rate-limits.test.sql covers the grants and the window behaviour.

## merqo entitlements

0025_vendor_entitlements.sql adds `stockkit.vendor_entitlements` (own-row select, service-role writes), `apply_vendor_entitlement` (maps the pushed email to the auth user and upserts only when `issued_at` is newer; service role only), `vendor_is_paid` (tier paid and `valid_until` null or in the future) and redefines `active_product_cap` to read it. 0026_drop_vendor_plan.sql carries `vendors.plan = pro` rows over as paid with no expiry, then drops the column and its grants. 0027_drop_pricing.sql drops `stockkit.pricing`. Apply 0025 to 0027 by hand (staging, then prod) before deploying: the app no longer reads `vendors.plan`. vendor-entitlements.test.sql covers the function and the cap.

## Prod-only objects

0028_drop_prod_only_product_components.sql drops `product_components`, `stock_movements.linked_movement_id` and the `prevent_nested_components` / `record_linked_movement` functions that existed only on prod (SK-01). It raises if any `linked_movement_id` is set, and is a no-op on databases that never had them. drop-product-components.test.sql asserts they are gone. Apply by hand (staging, then prod).

0029_realign_schema_drift.sql re-asserts the `vendor_avatars_vendor_*` storage policies, the four-value `stock_movements_reason_check` and a narrow `service_role` grant (SELECT, INSERT, REFERENCES, TRIGGER) on `stock_movements`, so every environment matches the migrations regardless of Postgres version.

`0033_qkit_sales_deduction.sql` deducts completed QKit orders from linked
products and returns them when a completion is undone: four `qkit_*` tables,
`sale`/`sale_reversal` movements, the apply functions and a five-minute
`pg_cron` job (a procedure that commits per vendor) where available. It needs `0030` to `0032`, does nothing without
`merqo.kit_events`, and must be applied before the code that calls it is deployed.
