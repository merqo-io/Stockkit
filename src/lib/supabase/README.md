# supabase

## Purpose

The Supabase client factories (browser, server) and the session-refresh
middleware helper that `src/proxy.ts` calls on every request.

## Contents

- `client.ts` — `createClient()`: wrapper binding the `stockkit` schema and
  cookie domain onto `@merqo/ui`'s browser client.
- `server.ts` — `createServerClient()`/`createServiceClient()`: server-side
  clients for Server Components, Server Actions, and route handlers; the
  service-role client bypasses RLS.
- The wrappers pass `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` (`.merqo.io` in
  staging/prod, blank locally) to the shared clients, so auth cookies share a
  domain with merqo and LoopKit. Unset keeps host-only cookies. The
  service-role client never touches cookies.
- `env.ts` — fail-fast validation of `NEXT_PUBLIC_SUPABASE_*` env vars.
  `env.test.ts` checks that a missing value fails at import and is named.
- `middleware.ts` — `updateSession()`: refreshes the Supabase session cookie
  and redirects unauthenticated requests. `isProtectedPath()` matches both
  `/dashboard` and `/admin` gate on a session, while every other path
  (public pages included) only refreshes it (`refreshPublicRoutes`), so the public
  layout, which cannot write cookies, never sees an expired token.
- `middleware.test.ts` — covers public paths, `/dashboard`, `/admin`
  (including nested paths), and the auth-unreachable degrade-to-redirect case.

## Boundary and coverage

clients.test.ts verifies owned StockKit schema selection and client separation. Browser clients use only public Supabase values; the service-role factory remains server-only. These mocked factory tests do not replace database policy tests.

`middleware.ts` clears the host-only copy of any auth cookie the browser sends twice (host-only plus `.merqo.io`) on every request, with no one-time marker, so a re-created duplicate cannot send the vendor back to /login.
