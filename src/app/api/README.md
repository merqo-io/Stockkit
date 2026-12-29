# api

## Purpose

Route handlers served under `/api`.

## Contents

- `route.ts` — `GET /api`: JSON `{ status: 'ok', timestamp }`, wrapped in `withLogging`.
- `cron/` — Vercel cron jobs, `CRON_SECRET` bearer (own README).
- `health/` — `GET /api/health`, the uptime probe (own README).
- `merqo/` — bearer-authenticated endpoints merqo calls (own README).
- `qkit/` — the endpoint QKit calls after an order completes (own README).

## Parent

[app](../README.md)
