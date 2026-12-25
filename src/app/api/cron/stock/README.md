# src/app/api/cron/stock

## Purpose

`GET /api/cron/stock` sends due low-stock alerts.

## Contents

- `route.ts`: checks the `CRON_SECRET` bearer, then runs `sendStockAlerts()` for
  every vendor, batch after batch within a time budget. Answers `{ vendors }`, the number of vendors it claimed alerts
  for. `route.test.ts` covers the auth cases.

## Parent

[cron](../README.md)
