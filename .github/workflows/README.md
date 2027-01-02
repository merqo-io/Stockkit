# workflows

## Purpose

GitHub Actions CI pipelines: `ci.yml` (harness integrity, merge gates, check,
unit tests, build, e2e public smoke, db migrations + RLS, README-freshness gate)
and `security.yml` (gitleaks secret scan, dependency audit, CodeQL).

## Contents

- `ci.yml` — triggers on push to `main` or `staging` and on every PR; every job is
  skipped for the `staging-sync` push to `staging`, which repeats a commit also
  tested on `main`. Workflow-level
  `permissions: contents: read` gives every job a read-only token; a job that
  needs more must declare it itself. Jobs: `test`
  ("check + unit": `pnpm install --frozen-lockfile`, `.claude/verify-harness.sh`,
  the `.claude/ci-gates.sh` gates, `pnpm check` and `pnpm test:ci`; the PR-only
  gates, including changelog, comments and changed-line coverage, compare with the
  PR base branch and honour the `skip-changelog`, `skip-comment-check` and
  `allow-gate-change` labels; change size is skipped on a `staging` to `main`
  promote);
  `build` ("build (next build)": builds with dummy Supabase env vars, checks the
  bundle budget, then smoke-tests the built app; its
  `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` is a fixed fake key that keeps the
  bundle size repeatable, never a deployment setting); `db` ("db (migrations +
  pgTAP RLS)" — `supabase db start` applies every migration in
  `supabase/migrations/`, failing the job if one is malformed, then
  `supabase test db` runs the pgTAP suite in `supabase/tests/`, then a step
  `CALL`s `stockkit.apply_all_qkit_sales()` on CI-only fixtures, which pgTAP
  cannot do from inside a transaction);
  `mutation` ("mutation (changed lib)", PR-only and skipped on `staging`
  promotes: Stryker over the `src/lib` files the PR changes, advisory, so a
  low score does not fail it);
  `readme-freshness`
  (PR-only — if a folder's files changed, that folder's `README.md` must
  also be in the PR diff; skippable via the `skip-readme-check` label);
  Also `e2e` ("e2e (public smoke)": installs Chromium and runs the Playwright specs in `e2e/` against `pnpm dev` with dummy Supabase values).
- `security.yml` — triggers on push to `main`, every PR, and a weekly cron
  (`0 6 * * 1`, CodeQL only). Default job permission `contents: read`. Jobs:
  `gitleaks` ("secret scan" — skipped on the scheduled run; checks out full history, installs the pinned gitleaks release binary with a SHA-256 check
  because gitleaks-action needs a paid license on organization-owned repos, and scans the PR commits); `audit`
  ("dependency audit (pnpm)" — skipped on the scheduled run; hard-gates via
  `.claude/ci-gates.sh deps`, a fail-closed dependency audit
  with an expiring allowlist in `.claude/dep-audit-allow.txt`);
  `codeql` ("CodeQL (javascript-typescript)" — only runs
  `if: github.event.repository.private == false`, i.e. self-skips on this
  private repo since code-scanning upload requires GitHub Advanced Security
  on private repos; would self-enable if the repo went public — uses
  `security-extended` queries, needs `security-events: write`).

- `staging-sync.yml`: on push to `main` (or a manual run), fast-forwards the
  `staging` branch onto `main`'s commit after a staging -> main promotion (a
  merge commit). `stockkit-staging.merqo.io` deploys through Vercel's git
  integration on pushes to `staging`, so there is no deploy hook.
  Fast-forward only: a diverged `staging` fails the job instead of being
  overwritten. The push uses a token minted
  for the `merqo-staging-sync` GitHub App (repo secrets `STAGING_SYNC_APP_ID`
  and `STAGING_SYNC_APP_PRIVATE_KEY`) because a ruleset limits `staging` pushes
  to that app; the job's own `GITHUB_TOKEN` is `contents: read`.

## Connectivity

Both workflows pin every third-party action to a full commit SHA (with a
version comment) rather than a floating tag. `ci.yml`'s `db` job depends on
every file in `supabase/migrations/` applying cleanly and on
`supabase/tests/rls.test.sql`'s inline fixtures (no seed data needed).
`ci.yml`'s `test` job depends on `.claude/verify-harness.sh` and
`.claude/harness.json` (one level up, outside this folder) staying in sync —
see `.claude/README.md`. `security.yml` is what the `secret-scan`
step in `lefthook.yml` mirrors locally, minus CodeQL/audit.

The `readme-freshness` gate skips `.claude/.harness-base/`, a snapshot of seeded harness files with no READMEs of its own, and `changelog.d/`, so a PR that only adds a changelog fragment passes.

## Parent

[.github](../README.md)

Every job in `ci.yml` and `security.yml` has a `timeout-minutes` (10, sized at over 2x the slowest recent successful run; CodeQL gets 30). Both files also share a workflow-level `concurrency` group per PR or ref that cancels superseded runs on pull requests only, so pushes to `main` and `staging` and scheduled scans always finish.

The PR-only gates in `ci.yml` fail when `origin/<base>` is missing and read the base branch from `env`.
