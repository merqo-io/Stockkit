# activity

## Purpose

The staff view of `admin_audit`: admin, vendor and merqo actions.

## Contents

- `page.tsx`: `AdminActivityPage` with action and Singapore-day filters and server-side paging, all in the URL. Actions no capability covers are named in `LEGACY_ACTIONS` (`src/lib/admin-manifest.ts`).
- `loading.tsx`: the shared activity skeleton.

`listAudit` (`src/lib/admin-data.ts`) names the actor (System for merqo, a staff email, or the vendor) and puts only a vendor's name in the Vendor column.

## Parent

[admin](../README.md)
