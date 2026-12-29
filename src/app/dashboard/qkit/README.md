# src/app/dashboard/qkit

## Purpose

`/dashboard/qkit`: the switch for taking stock on completed QKit orders, the
links from menu items to products, and what needs attention.

## Contents

- `page.tsx` syncs the vendor's orders, reads the data and picks between the
  menu, the empty state (no booth) and the error state (booths unreadable).
- `loading.tsx` mirrors the page header and section spacing, so nothing moves
  when the page arrives.
- `actions.ts`: the switch (`set_qkit_sales`) and link changes, all through the
  RLS client with the vendor taken from the session.
- `sales-switch.tsx`, `link-controls.tsx`, `use-save.ts`: the client controls.
- `menu-links.tsx`, `needs-attention.tsx`: the lists.

## Parent

[dashboard](../README.md)
