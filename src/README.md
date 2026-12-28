# src

## Purpose

The StockKit application source.

## Contents

- `app/`: the App Router tree (landing, vendor dashboard, admin console, auth, API routes).
- `components/`, `hooks/`, `lib/`: UI, shared hooks and domain logic.
- `proxy.ts`: Next 16 proxy. Refreshes the Supabase session, then sets the CSP (a per-request nonce on dynamic routes, the static policy elsewhere) and `X-Robots-Tag` off production. It is the shared `createProxy`; `lib/nonce-prefixes.ts` lists the nonce routes. Its test also checks that the `/auth/confirm` pages get a nonce like `/auth/callback`, and that the public static pages (`/`, `/about`, `/faq`, the legal pages) keep the static policy.

`proxy.test.ts` also checks that a signed-out server call to `/api/qkit/sales-sync` is not redirected.

## Parent

[StockKit](../README.md)
