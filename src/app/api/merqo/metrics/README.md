# metrics

## Purpose

`GET /api/merqo/metrics` — merqo hub's polling endpoint for StockKit's
cross-kit health/revenue dashboard. Bearer-secret gated (`bearerOk`,
`MERQO_METRICS_SECRET`) — merqo hub is the only caller.

## Contents

- `route.ts`: reads `vendors`, `products`, `stock_movements` and the
  `vendor_entitlements` cache concurrently (the Free/Pro mix now comes from the
  cache, since `vendors.plan` was dropped), calls `computeStockkitMetrics` (`src/lib/metrics.ts`), and
  returns the result shaped to merqo's `metricsPayloadSchema`. StockKit has
  no checkout/order concept — `src/lib/metrics.ts`'s own header comment
  documents the best-fit mapping onto its inventory domain: `revenue_cents_*`
  is money spent on `restock` movements (the product's cost at that moment when no price was given), `gmv_cents_30d` is a live
  on-hand-inventory-value snapshot (not a real 30d flow), and
  `pending_upgrade_requests` is always `0` because upgrade requests live in merqo's shared support inbox rather than a StockKit request queue.
- `route.test.ts` — auth, success and upstream-failure cases for the route above, including a failed plan read.

## Parent

See the repo root [README.md](../../../../../README.md) for the full layout.

The route is gated by `guardMerqoRoute` (`src/lib/merqo-auth.ts`): 120 requests per minute per route and IP (429 with Retry-After, fails open on limiter error), then the bearer check; a 401 logs route, reason and IP, never the token.
