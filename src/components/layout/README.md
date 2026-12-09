# src/components/layout

Site chrome shared across routes: `SiteFooter` (public marketing footer —
the dashboard has its own `DashboardNav` from `@merqo/ui`, and the public
nav lives in `src/components/landing/nav.tsx`, not here), plus
nothing else: `Providers` (theme provider and toaster) comes from `@merqo/ui`.

`SiteFooter` is a single-row, bordered footer (`border-t`, transparent
background) matching QKit's landing footer exactly — a `StockKit` wordmark
(also `/#top`), an `a merqo kit` tagline, the `© 2026 merqo` credit line, rendered with the shared `Footer`'s `layout="compact"`, an `/about` link, an `/faq` link (the shared `Footer`'s `faqHref`, on for both layouts since the page is public), `@merqo/ui`'s `LegalFooterLinks`
(Terms/Privacy, linking to `/legal/terms`/`/legal/privacy`), and (via the `showSignIn` prop,
on for the public layout only) a `Vendor sign in →` link. It's shared by
the public layout and the dashboard layout — `showSignIn` stays off for the
dashboard call since a signed-in vendor there is, by definition, already
signed in; the legal links show on both. `site-footer.dom.test.tsx` covers
both link sets rendering with the right `href`s.

`SiteFooter` forwards `reserveBackToTop` to the shared `Footer`; the public layout (which renders `BackToTop`) sets it, the dashboard layout does not.

`@merqo/ui`'s `Providers` mounts the theme provider and the toaster
(rich colours for error/success toasts); there is no local copy. It doesn't wrap any
client-side data-fetching context (no `QueryClientProvider`) — this app
uses Server Components + Server Actions throughout, per AGENTS.md, so
there's nothing for one to do.

## Shared package note

`SiteFooter` is now a thin adapter over `@merqo/ui`'s shared `Footer`, supplying StockKit's wordmark and copy. The shared component gained `showSignIn` and `copyright` props in v0.31.0 precisely so this kit could stop carrying its own copy of a layout that never actually differed.
