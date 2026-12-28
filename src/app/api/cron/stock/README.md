# src/app/api/cron/stock

## Purpose

`GET /api/cron/stock` applies completed QKit orders, then sends due low-stock alerts.

## Contents

- `route.ts`: checks the `CRON_SECRET` bearer, runs `applyAllQkitSales()` (within
  its own time budget; a failure is logged and the alerts still go out), then `sendStockAlerts()` for
  every vendor, batch after batch within a time budget. Answers `{ vendors }`, the number of vendors it claimed alerts
  for. `route.test.ts` covers the auth cases.

## Parent

[cron](../README.md)
