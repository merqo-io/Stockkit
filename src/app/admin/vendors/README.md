# vendors

## Purpose

The staff vendor list and the page for one vendor.

## Contents

- `page.tsx`: `AdminVendorList` with name search, status filter, count and paging, all in the URL. Most urgent first, newest signup on ties. Adds Why (the reason for the status), Plan, Products, Last movement and Joined columns. Status comes from the whole ledger, so `listVendors` filters and pages in memory.
- `loading.tsx`: the shared list skeleton.
- `[id]/`: the vendor page (own README).

## Parent

[admin](../README.md)
