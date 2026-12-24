# src/app/api/cron

## Purpose

Scheduled jobs, run by Vercel cron (`vercel.json`), production only.

## Contents

- `stock/route.ts`: `GET /api/cron/stock`, every 5 minutes. Sends due low-stock
  alerts (`@/lib/alerts`). Requires `Authorization: Bearer $CRON_SECRET`; answers
  `401` to everything when the secret is unset.

## Parent

[api](../README.md)
