# src/app/dashboard/reports

## Purpose

`/dashboard/reports`: the value of a vendor's stock over 30 days, 90 days or
12 months, waste and restock cost, and a stock list as at a date with CSV.

## Contents

- `page.tsx` reads `?period=` and `?asAt=` (bad values fall back to 30 days and
  today), calls the `0032` functions and shows the empty state until the first
  stock movement.
- `report-controls.tsx` holds the client wrappers: period links, chart and CSV
  button.
- `actions.ts` builds the stock list CSV.

## Boundary and coverage

Free shows 30 days; the longer periods, the stock list and the CSV are Pro. The
page and the action check the tier, and the SQL functions enforce it again.
The figures are estimates from the vendor's own counts and costs, so the copy
never calls the report tax-ready.
