<!-- protostar: nextjs@7.2.2 -->

# AGENTS.md — StockKit

> STOP — This project diverges from the stock Protostar Next.js stack on
> the data layer only. Auth/DB are **Supabase** (`@supabase/ssr`, shared
> project, schema per kit), not
> better-auth + Drizzle. Authorization is enforced in Postgres via **RLS**, not
> an app repository layer. Runtime matches Protostar: Next 16, route protection in
> `src/proxy.ts`, and `cookies()`/`headers()`/`params`/`searchParams` are async.

## What StockKit is

Inventory tracking for small vendors: products, a stock in/out ledger with a running
on-hand count and per-unit cost, low-stock alerts (optionally on Telegram,
`src/lib/alerts/`) and reports. Completed QKit orders can deduct stock (off by
default): `src/app/api/qkit/sales-sync/README.md`.

## Stack

Next.js 16 · App Router · Turbopack · TypeScript strict · Tailwind v4 ·
shadcn/ui (new-york) · React Hook Form · Zod · Supabase (`@supabase/ssr`) ·
Vitest · pnpm · Node ≥24.22.1

## Commands

```bash
pnpm dev          # dev server — http://localhost:3000
pnpm build        # production build
pnpm test         # run test suite (vitest)
pnpm test:e2e     # playwright smoke + stock flow (no live database)
pnpm test:mutation # Stryker over src/lib — advisory, on demand
pnpm typecheck    # tsc --noEmit
pnpm lint         # eslint
pnpm check        # prettier --check + eslint + tsc --noEmit + route-logging check
pnpm format       # prettier --write
```

Tests: `*.dom.test.tsx` for anything rendered (Testing Library + jsdom),
`*.test.ts`/`*.test.tsx` for plain logic. Playwright specs: `e2e/README.md`.

## Git Workflow

- Branch `feat/*` or `fix/*` from an up-to-date `staging`; open the PR into `staging` (squash is fine).
- After merge, test on `stockkit-staging.merqo.io`, not `*.vercel.app`: the sign-in cookie only works on `merqo.io` hosts.
- Promote with a PR `staging` -> `main` merged as a **merge commit** (never squash or
  rebase), so `staging-sync` can fast-forward `staging`.
- Never commit directly to `main` or `staging`.

## Data model

File layout: `docs/FILE-LAYOUT.md`. Full schema notes: `docs/DATA-MODEL.md`. Rules
that bind every change:

- `stock_movements` is an append-only ledger (no update/delete RLS policy,
  immutable even to the row's owner). `admin_audit` is likewise never updated
  or deleted; the service-role client has no `update`/`delete` grant on
  either table (`0015_audit_immutability.sql`). Cost history
  (`product_cost_changes`) is append-only too, written by a trigger.
- Stock changes are written only by `SECURITY DEFINER` functions:
  `record_stock_movement` (vendor; checks `auth.uid()` owns the product,
  rejects a move below zero), the opening-balance trigger on product insert,
  and `apply_qkit_sales` (service-role execute, or a vendor's own via
  `sync_my_qkit_sales()`; stops at zero and records the shortfall). Never
  write the ledger or an existing `on_hand` any other way.
- RLS is on for every `stockkit` table: a vendor sees/edits only their own
  rows, several tables are read-only or closed to them (policies and grants:
  `docs/DATA-MODEL.md`). No public read of any `stockkit` table.
- **Retention: keep `admin_audit` and `stock_movements` rows for 5 years**
  (IRAS norm for a small Singapore business); no purge job exists yet.

## Rules (always)

- TypeScript strict — no `any`, no `@ts-ignore`.
- Validate all user input with Zod at every boundary (forms + server actions).
- Authorization lives in **RLS policies**, not in app code. Never widen a
  policy to "fix" a query — fix the query or the session instead.
- Use the **service-role client** (`createServiceClient`) only in Server
  Actions / Route Handlers, never in client components, and only when a task
  genuinely needs to bypass RLS. Vendors' stock, product and link writes go
  through the RLS-scoped `createServerClient()`; current service-role uses are
  listed in `docs/DATA-MODEL.md`.
- No secrets in `NEXT_PUBLIC_*`. `NEXT_PUBLIC_SUPABASE_*` are inlined at
  build time — rebuild after changing them.
- `@supabase/ssr` and `@supabase/supabase-js` versions must stay compatible
  (check `package.json`, not this number, since both get bumped) or every
  query degrades to `never`.
- After editing the schema, update both `supabase/migrations/` and
  `src/lib/types.ts` (or regenerate via `supabase gen types typescript`).
- Comment hygiene: own-line comments only (no trailing inline comments),
  enforced by `no-inline-comments: error`; no committed dead/commented-out
  code, enforced by `sonarjs/no-commented-code: error`.
- `font-mono` on every quantity/cost figure shown to the vendor — the app's
  one deliberate typographic signature (a "ledger" motif). Don't drop it on
  new numeric displays.
- Green/amber/red (`--stock-ok`/`--stock-low`/`--stock-out`) are for stock-level
  status only, never the brand accent.
- Every page under `/dashboard` sets `export const revalidate = 0`, so Next never
  prerenders a page that needs a session.
- Protostar has **no Supabase support**. Do **not** run `protostar:add (auth)` or
  `(database)` — they install better-auth / Drizzle and will break RLS.

## AI Harness

Binding invariants and protected files: `docs/CONSTITUTION.md`. Hooks, permissions,
git hooks and skill security: `docs/harness.md`; CI jobs: `.github/workflows/README.md`.

- Never read or write secret files. Edits to governance files and CI/CD need human approval.
- `regen-harness.sh` is human-run only; an agent must not re-bless its own baseline.
- Dependency-audit suppressions expire and go only in `.claude/dep-audit-allow.txt`.

`.env.local` has empty Supabase values on purpose: the fail-fast error from
`src/lib/supabase/env.ts` is expected in a checkout without a live project.
Adoption history: `docs/meta/templatecentral-adoption-log.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
