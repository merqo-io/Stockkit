# src/lib/reports

## Purpose

Logic behind `/dashboard/reports`, kept out of the page so it can be tested.

## Contents

- `period.ts`: the periods, request parsing and Singapore day ranges.
- `summary.ts`: tile figures, chart points and the one-sentence summary from
  `stock_value_series` rows.
- `stock-list.ts`: paged read of `stock_list_as_at` and its CSV, guarded against
  spreadsheet formulas in names and units.
