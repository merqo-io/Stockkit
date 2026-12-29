# activity

## Purpose

The staff view of `admin_audit`: admin, vendor and merqo actions.

## Contents

- `page.tsx`: `AdminActivityPage` with action, vendor and Singapore-day filters and server-side paging, all in the URL. Actions no capability covers are named in `LEGACY_ACTIONS` (`src/lib/admin-manifest.ts`).
- `loading.tsx`: the shared activity skeleton.

`listAudit` (`src/lib/admin-data.ts`) names the actor (System for merqo, a staff email, or the vendor) and puts only a vendor's name in the Vendor column, linked to that vendor's page.

`?vendor=<id>` is set by the link on a vendor's page and shows the same history as that page: the vendor's own product actions and actions aimed at them. The value must be an existing vendor's UUID; anything else shows no rows.

## Parent

[admin](../README.md)
