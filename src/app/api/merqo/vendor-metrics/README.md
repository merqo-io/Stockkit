# src/app/api/merqo/vendor-metrics

`GET /api/merqo/vendor-metrics?email=`: a vendor's own figures for the tile on
merqo's vendor dashboard. Bearer `MERQO_METRICS_SECRET`, like the other merqo
reads. The contract is merqo's `src/lib/vendor-metrics-schema.ts`.

## Figures

In order, the first being the headline:

- Active products: products that are not archived.
- Low or out of stock: active products at or below their low-stock threshold,
  the same rule as the dashboard (`stockStatusFor`).
- Stock movements (7 days): ledger rows since Singapore midnight six days ago,
  opening balances included, automatic QKit sales and their reversals excluded.

Free caps movement history per product, so a Free vendor gets the first two
only.

## Errors

401 bad or unset secret, 400 missing or invalid email, 404 no user or no
stockkit vendor row, 429 rate limited, 503 failed read. A vendor with no
activity gets zeros with 200.

`route.test.ts` also checks that a missing movement count answers 503, not zero.

## Parent

[merqo](../README.md)
