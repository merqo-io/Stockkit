# src/app/(public)

The marketing landing page. `page.tsx` composes the section components in
`src/components/landing/` inside a `<div id="top">` (the anchor target for
the nav wordmark's `/#top` link) — no CTA band above the footer,
matching QKit's landing page. `layout.tsx` wraps it with `Nav`
(`src/components/landing/nav.tsx`) and the shared `SiteFooter`, fetches the
session so both can render auth-aware (passing `showSignIn={!authed}` to
`SiteFooter` — hidden once signed in), and renders `BackToTop` as a
fixed-position sibling of `SiteFooter`.

`about/` (own README) is the "Why merqo" page — also under this route
group so it inherits the same `Nav`/`SiteFooter`/`BackToTop` chrome and
auth-aware session check for free.

`faq/` (own README) is the standalone `/faq` page, the shared `FaqPage`
from `@merqo/ui`; it too inherits the chrome from this layout.

## Shared package note

`BackToTop` now comes from `@merqo/ui` (v0.31.0) rather than `@/components/landing/back-to-top`.

The landing is waitlist-only: signed-out CTAs link to `WAITLIST_URL` (`src/lib/constants/routes.ts`) and no pricing is shown beyond the pilot notice in the FAQ.

`layout.tsx` reads the signed-in vendor's shared stall name (`merqo.vendor_profile.stall_name`, the dashboard's source) through `readVendorStallName` and maps it with `toNavUser` (fallbacks: full name, email prefix, then "Account"; avatar kept only when https) and passes the result to `Nav` as `user`; it deliberately does not call `resolveVendorName`, which can create the shared profile row. A missing row or failed read falls back without throwing.

The landing page itself is now a product-acting hero (the Overview screen in a `PhoneFrame`), a 3-step journey (Count, Restock, Low stock), three FAQ rows and a closing call, all from `src/components/landing/`.

`layout.tsx` passes `reserveBackToTop` to `SiteFooter` because it renders `BackToTop`; without it the shared `Footer` (v0.74.0+) reserves no space for the button.
