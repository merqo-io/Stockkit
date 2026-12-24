# src/app/api/cron

## Purpose

Scheduled jobs, run by Vercel cron (`vercel.json`), production only.

## Contents

- `stock/route.ts`: `GET /api/cron/stock`, daily at 08:00 Singapore time
  (Vercel Hobby allows no more; a more frequent schedule needs Pro). Drains due
  low-stock alerts (`@/lib/alerts`). Requires `Authorization: Bearer $CRON_SECRET`; answers
  `401` to everything when the secret is unset.

## Parent

[api](../README.md)
