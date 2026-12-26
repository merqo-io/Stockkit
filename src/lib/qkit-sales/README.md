# qkit-sales

## Purpose

Server side of QKit sales deducting stock. The work itself is in the database
(migration `0033`); these wrappers call it and never throw, so a failure can
never break a page or hold back stock alerts.

## Contents

- `sync.ts`: `syncMyQkitSales`, the signed-in vendor's own orders, run by the
  overview and products pages before they read stock.
- `apply.ts`: `applyAllQkitSales`, every vendor with sales on, run by
  `GET /api/cron/stock` before it sends alerts: one call per vendor, repeated
  while a batch comes back full, within `SALES_BUDGET_MS`. The order is
  shuffled each run, so a short budget does not starve the same vendors.

## Parent

[lib](../README.md)
