# scripts

## Purpose

Repo tooling run outside the app.

## Contents

- `check-route-logging.mjs` fails `pnpm check` when an App Router API handler under `src/app/api` is not wrapped in `withLogging()`.
- `check-*.sh`, `check-comments.{mjs,py}`, `duplicate-tests-ts.mjs`, `scan-secrets.sh`, `test-budget.sh`, `smoke.sh`, `generate-sbom.sh`: one merge gate each, run by `lefthook.yml` and `.claude/ci-gates.sh` (`docs/harness.md`). `check-docs.sh` takes project-relative file arguments, on Windows too.
- `gate-baseline.sh`, `gate-baselined.sh`: record findings that predate a gate and fail only new ones.
- `gate-ratchet.sh`: refuses a change that weakens a gate compared with the base branch.
- `lib.sh`, `seeded-files.sh`, `seeded-diff.sh`, `run-verify.sh`: shared helpers for the gates and git hooks.
- `set-coverage-floor.sh`, `remove-harness.sh`: run by hand.
- `staging-migrate.sh` applies `supabase/migrations` to the shared staging Supabase project with psql, one transaction per file. Run it inside `postgres:17.6-alpine` with the repo mounted at `/repo` (merqo's `docs/STAGING.md`). With no arguments it bootstraps every file and refuses if the `stockkit` schema already exists; with file arguments it applies only those, for the staging-first migration gate.

## Parent

[StockKit](../README.md)
