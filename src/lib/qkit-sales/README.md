# qkit-sales

## Purpose

Server side of QKit sales deducting stock. The work itself is in the database
(migration `0033`); the wrappers that call it never break a page or hold back
stock alerts. The rest shapes the `/dashboard/qkit` screen.

## Contents

- `sync.ts`: `syncMyQkitSales`, the signed-in vendor's own orders, run by the
  overview and products pages before they read stock.
- `apply.ts`: `applyAllQkitSales`, every vendor with sales on, run by
  `GET /api/cron/stock` before it sends alerts: one call per vendor, repeated
  while a batch comes back full, within `SALES_BUDGET_MS`. The order is
  shuffled each run, so a short budget does not starve the same vendors.
  `applyVendorQkitSales` does one vendor, after a read of their switch.
- `sync-vendor.ts`: `syncVendorSales`, apply then alerts for one vendor, run
  after the response of `POST /api/qkit/sales-sync`.
- `menu.ts`: joins booths, links and products, and sets aside links whose booth
  or item is gone.
- `enough.ts`: how many more of an item the stock covers.
- `attention.ts`: the last 30 days of unlinked sales, shortfalls and uncounted
  orders, bounded and worded for vendors.

When two of a vendor's orders complete close together, the second apply may be
skipped by `0033`'s vendor lock. The five-minute job then applies it, and its
alert waits for the next call from QKit or the daily cron.

## Parent

[lib](../README.md)
