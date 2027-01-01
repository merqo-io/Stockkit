<!-- protostar: nextjs@7.2.2 -->

# AGENTS.md — StockKit

> STOP — This project diverges from the stock Protostar Next.js stack on
> the data layer only. Auth/DB are **Supabase** (`@supabase/ssr`, shared
> project, schema per kit), not
> better-auth + Drizzle. Authorization is enforced in Postgres via **RLS**, not
> an app repository layer. Runtime matches Protostar: Next 16, route protection in
> `src/proxy.ts`, and `cookies()`/`headers()`/`params`/`searchParams` are async.

## What StockKit is

Inventory tracking for small vendors. A vendor signs in, adds the products
they stock, and logs stock in/out (restock, waste, adjustment) against a
running on-hand count and per-unit cost. The dashboard surfaces total
inventory value and low/out-of-stock alerts, optionally sent to Telegram
(`src/lib/alerts/`), and `/dashboard/reports` shows stock value over time.

Completed QKit orders can deduct stock (`/dashboard/qkit`, off by default,
menu items linked to products). QKit nudges `POST /api/qkit/sales-sync`;
a five-minute `pg_cron` job (where available), a daily cron and dashboard page
loads catch up.

## Stack

Next.js 16 · App Router · Turbopack · TypeScript strict · Tailwind v4 ·
shadcn/ui (new-york) · React Hook Form · Zod · Supabase (`@supabase/ssr`) ·
Vitest · pnpm · Node ≥24.22.1

This app uses Server Components and Server Actions. The unused scaffold dependency `@tanstack/react-query` was removed after source, test and tooling reference checks.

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

Playwright (`e2e/`) covers the public pages, the signed-out auth guard and,
against a stand-in Supabase, a signed-in render smoke and the stock flow.
Component behavior (anything rendered with Testing Library +
jsdom) is covered by `*.dom.test.tsx` files; plain logic/schema/lib tests
use `*.test.ts`/`*.test.tsx` — same convention as QKit/LoopKit. Auth,
dashboard, and products all have real coverage now; it's not yet
comprehensive everywhere (`db` RLS-adjacent coverage and a few older paths
are still ahead of it).

## Git Workflow

- Branch `feat/*` or `fix/*` from `staging`; open the PR into `staging`
  (squash is fine). CI runs on it.
- After merge, Vercel's git integration deploys `stockkit-staging.merqo.io`
  (Preview env, staging Supabase). Test there, not on `*.vercel.app`: the
  sign-in cookie only works on merqo.io hosts and branch previews are disabled.
- Promote with a PR `staging` -> `main` merged as a MERGE COMMIT (never
  squash or rebase) so the staging-sync workflow can fast-forward `staging`
  onto `main`.
- Never commit directly to `main` or `staging`.

## File Layout

Source tree map: `docs/FILE-LAYOUT.md`.

## Data model

Full schema notes: `docs/DATA-MODEL.md`. Rules that bind every change:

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

The harness adoption reviews (what was adopted and what was not, including
the move from templateCentral to Protostar) are in
`docs/meta/templatecentral-adoption-log.md`.

## AI Harness

PreToolUse(Read|Edit|Write): normalize Windows and relative paths; hard-block
secret-file reads and writes (environment files except the blank templates,
secret directories and certificate/credential files). Governance and CI/CD
writes require human approval; their reads are allowed. Ordinary application
code, skills and specifications remain unrestricted. The Bash guard continues
to block hook bypasses, protected-branch force pushes and destructive guard edits.
UserPromptSubmit: credential-shaped input is blocked; injection-phrase matches
produce advisory context so quoted security research can proceed.
PreToolUse(Bash) also blocks reading environment files.
PostToolUse: comment-hygiene feedback after every Edit/Write.
Stop: typechecks and tests uncommitted changes; exit 2 feeds failures back, at
most three times, then reports `UNVERIFIED:`.
SessionStart (startup|resume|clear|compact): prints the always-on invariants only (AGENTS.md loads through the `CLAUDE.md` import).
`permissions`: max-privilege — bare-tool `allow` (Bash/Read/Edit/Write/web/Skill/
Task) so common work doesn't prompt; `deny` covers secret reads/edits and
irreversible ops (`rm -rf`, `git push --force`/`-f`, `git reset --hard`,
`git clean -fd/-fx`, `git filter-branch`, ref-delete), bare shells and `eval`. `ask` gates
`curl`, `wget` and `Edit(...)` on the governance files: `AGENTS.md`, `CLAUDE.md`,
`docs/CONSTITUTION.md`, `.claude/harness.json`, `.claude/settings.json` and its untracked local override.
Deny always wins; it's a guardrail, not a sandbox.
Git hooks (lefthook, `lefthook.yml`): pre-commit lints and formats staged files,
scans them with gitleaks when installed and runs the gate scripts; commit-msg
enforces Conventional Commits; pre-push runs the harness check, `pnpm check`,
tests with coverage and the merge gates in `.claude/gates.txt`. See
`docs/harness.md`.
CI (GitHub Actions): `ci.yml` runs the `.claude/ci-gates.sh` gates (changed-line
coverage ≥80%, changelog, comments, dependency audit, secrets, dead code,
bundle budget, smoke and the rest of `.claude/gates.txt`), a README-freshness
check, harness integrity and a `db` job (pgTAP RLS suite); `security.yml` adds a
full-history gitleaks scan, the same fail-closed dependency gate (expiring
suppressions only in `.claude/dep-audit-allow.txt`) and a dormant
self-skipping CodeQL job. Findings that predate a gate are recorded in
`.claude/gate-baseline.txt`; only new ones fail. An `e2e` job ("e2e (public smoke)") runs
the Playwright specs in `e2e/`. The advisory
"mutation (changed lib)" job runs Stryker (`stryker.conf.json`) on the
`src/lib` files a PR changes (none on `staging` -> `main` promotes; a low
score never fails it); `pnpm test:mutation` runs it on demand.
RLS isolation: `supabase/tests/rls.test.sql` via `supabase test db`.
Project skills (directory form, `<name>/SKILL.md`): `.claude/skills/` (`next-verify`, `skill-audit`, `supabase-migrate`, `test-consolidate`) | Agent: `.claude/agents/code-reviewer.md` |
Manifest: `.claude/harness.json`

## Project-Specific Notes

- No live Supabase project is configured in the dev/CI environment this app
  was built in — `.env.local` has empty Supabase values on purpose, so
  `src/lib/supabase/env.ts`'s fail-fast check throws a clear error instead of
  the app silently misbehaving. Every page under `/dashboard` sets
  `export const revalidate = 0` so Next never tries to statically prerender a
  page that needs a real session/DB round-trip.
- The design accent is "Reefer Frost" (as of 2026-08-19) — a chilled
  cyan-teal (`oklch(0.496 0.075 207.4)`-ish, `#1f6e78`), replacing the
  earlier steel/cobalt blue, deliberately distinct from QKit's warm
  ember and LoopKit's gold. Green/amber/red
  (`--stock-ok`/`--stock-low`/`--stock-out`) are reserved for
  stock-level status only — never reused as the brand accent.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
