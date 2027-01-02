# src/app

Next.js App Router routes. `(auth)` and `(public)` are route groups (no URL
segment) — `(public)` now also carries `about/`, the "Why merqo" page
(own README); `dashboard/` requires a session (enforced by `src/proxy.ts`) and,
as of `layout.tsx`'s legal-acceptance gate, a current terms/privacy
acceptance (own README); `admin/` (own README) is the merqo-team back-office
console. `proxy.ts` redirects signed-out visitors to `/login`; the server layout additionally requires `requireAdmin()` and returns 404 for a signed-in non-admin; `legal/` (own README) is the public terms/privacy pages plus
the `/legal/accept` interstitial the dashboard gate redirects a stale vendor
to; `auth/callback/` and `api/` are plain Route Handlers; `auth/confirm/` is the own-domain email-link step (own README).

`globals.css` also holds the `@media (pointer: coarse)` 44px touch-target rules
and the `.tap-area` utility, and its `prefers-reduced-motion` block switches off
pulse, spin and the tw-animate enter/exit animations. The landing has no
entrance animation, so there is no `fade-rise` keyframe.
Its base layer draws the default focus outline in the full `ring` colour, never at reduced opacity, which falls under 3:1 contrast.
It also defines the `--success` token (the stock-ok green, darker in light mode and lighter in dark mode) that the shared `DeltaPill` reads as `text-success`.
It also defines `--warning`, `--gold` and `--gold-foreground` (light and dark, text at least 4.5:1) for the shared `Badge` `warning` and `gold` variants.
`globals.css`'s `@source` includes `node_modules/@merqo/ui/dist` so the
shared package's Tailwind classes get compiled here too. Its color tokens
are named "Reefer Frost" in the file's own header comment (chilled
cyan-teal primary, frost-grey paper, crate-stamp crimson on
destructive/attention actions) — the founder-approved cross-kit brand
pick as of 2026-08-19. It also defines `.tour-example`/`.tour-example-row`/
`.tour-example-label` (0.75rem, the 12px text floor), the shared styling for the small HTML preview
embedded in the dashboard tour's first step — its stock-status indicator is
the real `StockStatusIndicator` component, rendered via `renderToStaticMarkup`,
not its own `.tour-example-pill` CSS class anymore (see
`src/components/README.md`'s `dashboard-tour.tsx` entry). `--card`/`--popover` were fixed to differ from `--background` in light mode after the Reefer Frost rebrand had accidentally collapsed them to the same value; dark mode was already correct, and later got a further brightness bump on top of that.

`layout.tsx` loads three fonts: `Lato` (body), `Geist_Mono` (the "ledger"
numeric signature), and `Fraunces` (`--font-display`, the family-wide shared
serif face — see `docs/business/2026-08-13-typography-family-standard.md`),
used on every wordmark plus the marketing hero's `<h1>`; dashboard/admin page
headings stay on the plain body sans, a deliberate Persuade/Operate split.
Its `metadata.title` is a default ("StockKit | Inventory Tracking") plus a
`%s | StockKit` template for per-page titles; the default follows every sibling
kit's "Name | Tagline" browser-tab shape.
The three font variable classes sit on `<html>`: Tailwind puts the default
`font-family` there, and a variable set any lower does not resolve at the root,
so the page falls back to the system font. Lato has no 500 or 600, so
`font-medium` draws as 400 and `font-semibold` as 700; `font-extrabold` draws
as 900.

`layout.tsx` also wraps the app in `@merqo/ui`'s `Providers` (next-themes
with `defaultTheme="system"` + `enableSystem`, plus the toaster), so the `.dark` palette in
`globals.css` applies from the OS/browser preference on first visit; the
manual override now lives in `@merqo/ui`'s `AccountMenu` (v0.18.0+,
signed-in only — theme switching is a signed-in preference, not a
public-nav control), persisted to localStorage and shared across every
route under this one provider.

`error.tsx` (nested-error boundary — anything below the root layout that
throws) and `not-found.tsx` (custom 404) are thin files over `@merqo/ui`'s
`ErrorPage` and `NotFound` (StockKit passes its own copy and `BrandText`
wordmark); `global-error.tsx` catches the one case
those can't — the root layout itself throwing — so it ships its own
`<html>`/`<body>` with inline styles hand-converted from `globals.css`'s
light-mode tokens, since it can't rely on the stylesheet having loaded (so it opts out of the
colour-literal lint rule). It renders `@merqo/ui`'s `GlobalError`, and the kit file
keeps the literal colour, font and radius values it passes.
Matches QKit's and LoopKit's three-file pattern. Their tests
(`error.dom.test.tsx`, `not-found.dom.test.tsx`, `global-error.dom.test.tsx`)
use the `.dom.test.tsx` suffix — StockKit's (and QKit's documented)
convention for full RTL+jsdom component-render tests, as opposed to plain
`.test.ts`/`.test.tsx` for lighter logic-only tests. They (and every other
`.dom.test.tsx` file) rely on `test/setup.ts`'s global RTL `cleanup()` and
jest-dom matchers instead of declaring their own per-file `afterEach`.

`mfa/` is the TOTP enrol/verify page that `requireAdmin()` redirects password-only admins to. `robots.ts` disallows crawling except on production. `(auth)/layout.tsx` forces per-request rendering so the nonce reaches the login and reset-password scripts.

`layout.tsx` wraps the tree in `AppLinks` (`src/components/app-link-provider.tsx`) so `@merqo/ui` client exports get `next/link` from context.

Dates and times on the admin and product-history pages render via `@merqo/ui` `Timestamp` (Singapore time), not the browser locale.
