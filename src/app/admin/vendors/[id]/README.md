# vendors/[id]

## Purpose

One vendor's staff page. An unknown or malformed id is a 404 page.

## Contents

- `page.tsx`: `AdminVendorPage` with the status, six key facts, why the vendor needs attention, recent audit activity and a link to the activity log filtered to this vendor. `loadVendor` reads that vendor's rows only and counts totals in the database.
- `vendor-panels.tsx`: read-only products (first 50, active ones first, with the cap stated) and the 15 latest stock movements (sales included), with a note once the list is full.
- `loading.tsx`: the shared vendor-page skeleton. Because it streams, a 404 here keeps the HTTP status 200.

## Parent

[vendors](../README.md)
