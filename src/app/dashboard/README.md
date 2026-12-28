# src/app/dashboard

The authenticated vendor dashboard (guarded by `src/proxy.ts`). `layout.tsx`
gets the session, redirects to `/login` if there isn't one, then calls
`@/lib/legal-gate`'s `requireCurrentLegalAcceptance(user.email)` — a signed-in
vendor whose accepted terms/privacy versions are stale is bounced to
`/legal/accept` (own README) before anything else in this layout runs.
StockKit has no shared `requireVendor`-style auth helper (unlike qkit/
loopkit/PayKit), so this inline call in the layout is the one real gate
entry point; every page under `/dashboard/*` renders through it, so none of
them duplicate the check (their own `if (!user) redirect('/login')` lines
are pure defense-in-depth against `proxy.ts`, not independent entry points).
`layout.tsx` first self-heals a missing `vendors` row via `@/lib/ensure-vendor-row` (a vendor signed in through merqo shares the auth cookie and may never hit `/auth/callback`; skipped when the row exists), then resolves the stall name (via `@/lib/vendor-name`'s
`resolveVendorName` — the shared `merqo.vendor_profile.stall_name`, same
source of truth `profile/page.tsx` reads, not the local `vendors.name`
column) + avatar URL (read defensively off `user.user_metadata`) and
renders `dashboard-nav.tsx`, a thin adapter over `@merqo/ui`'s composed
`DashboardNav`+`AccountMenu`: burger far-left below `sm` opening the same
Overview/Products/Reports/QKit links shown inline at `sm`+, avatar/account dropdown
far-right at every width, per
`docs/business/2026-07-21-dashboard-nav-standard.md` — the account
dropdown's avatar renders the vendor's uploaded profile icon when set,
falling back to initials otherwise. The shared component renders its own
sticky `<header>`, full-bleed edge-to-edge (`px-5 py-3.5` on the `<header>`
itself, with an internal `mx-auto max-w-7xl` wrapper as of `@merqo/ui`
v0.9.0 so the nav's content lines up with the page content below it), so
`layout.tsx` wraps it in a `display: contents` `<div>`, not a
box-generating element — a second wrapping `<header>` there would nest two
headers and break the inner one's `position: sticky` (no room in its
containing block to shift); see the regression test in
`layout.test.tsx`/`dashboard-nav.dom.test.tsx` guarding this. Feedback and
Get-help are `AccountMenu`'s built-in `FeedbackSheet`/`HelpSheet`, wired to
`submitFeedbackAction`/`submitSupportMessageAction` via throw-adapters (the
shared `onSubmit` contract expects a rejected promise on failure; these
actions return `{success, error}`) — there's no local
`feedback-form.tsx`/`support-form.tsx` anymore. `(overview)/` is the
stock-value/low/out-of-stock stats page; `products/` is the products
workspace; `profile/` is the account-settings page; `plan/` is the
Free/Pro plan page (own README).

`layout.tsx`'s `<main>` is the single width container for every dashboard
page: `mx-auto w-full max-w-7xl px-6`, matching qkit/loopkit/PayKit's
canonical dashboard width (Tailwind's built-in `max-w-7xl`, 1280px).
Pages choose one of two shared widths through `PageContainer` from
`@merqo/ui`: `full` (the default, fills `<main>`) for data, list and overview
pages (`(overview)/`, `products/`), and `form` for settings-style pages
(`profile/`, `plan/`). Each page and its skeleton must use the same width, so
`plan/` and `profile/` have their own `loading.tsx` instead of falling back to
the full-width `loading.tsx` here. `page-width.test.ts` fails when any
`page.tsx` or `loading.tsx` under this folder carries a literal `max-w-*`
class; a legitimate inner cap belongs in the component the page renders.

Individual pages under it only ever add their own vertical padding
(`py-8`/`py-12`) — none of them own a width/horizontal-padding wrapper
anymore. This replaces the old `.max-w-site` utility (`max-w-[1184px]`,
a StockKit-only third width value vs. the other kits), which has been
removed from `src/app/globals.css` now that nothing references it.

`qkit/` (own README) links the vendor's QKit menu to products.

`profile-form.tsx`'s stall-name and avatar saves call `router.refresh()`
on success — both are displayed by `dashboard-nav.tsx`, which is rendered
once by the persistent layout, so without an explicit refresh it would
keep showing stale data until a hard reload even though the underlying
write succeeded.

`loading.tsx` — a page-shaped skeleton (header, three `StatTileSkeleton` tiles, `ListSkeleton` rows from
`@merqo/ui`; `role="status"`, pulse off under reduced motion) shown while this segment (and
every nested page below it — overview, products, profile, all
`revalidate = 0`) is loading, matching QKit's `dashboard/loading.tsx`
pattern. Its test is
`loading.dom.test.tsx` — the `.dom.test.tsx` suffix for full RTL+jsdom
component-render tests, per this project's own convention.

`dashboard-nav.tsx`'s wordmark uses the shared `BrandText` gradient
treatment (`@/components/widgets`) instead of a hand-rolled two-span
split, matching the public nav and hero.

Sign out is the shared `signOutAction` server action (`src/app/actions/auth.ts`):
it clears the session server-side and redirects to `/login`; a failure rejects,
and `AccountMenu` shows the message inline in the dropdown, not a toast.

`dashboard-nav.tsx` also passes `@merqo/ui`'s `switchKits` prop, populated via
`getSwitchKits('stockkit')` (v0.14.1) rather than a locally hardcoded array
— it reads `@merqo/ui`'s own centralized `KIT_FAMILY` registry and returns
every other live kit (QKit, LoopKit, PayKit), each resolved to its real
`<kit>.merqo.io` domain (v0.14.1 fixed a bug where `KIT_FAMILY` pointed at
each kit's `-sg.vercel.app` deployment host instead, a different domain
from the shared-session cookie's `.merqo.io` scope) as a plain `<a href>`
to that kit's own dashboard, which renders as a "Switch products" submenu
at the top of the account dropdown. Adding a future kit is now a one-line
change in
`@merqo/ui`'s registry, not an edit to every consuming kit's own
`DashboardNav` wrapper. SSO via the shared `.merqo.io` cookie already signs a
vendor in everywhere, so this is pure in-product navigation, not a new
backend call: no per-vendor filtering, since every live kit's dashboard
already handles a signed-in vendor gracefully even without that kit's own
vendor row.

`loading.dom.test.tsx` relies on `test/setup.ts`'s global RTL `cleanup()`
instead of a per-file `afterEach` (`dashboard-nav.dom.test.tsx` still
declares one, for its sign-out/feedback/support action mock resets).

`layout.test.tsx` — logic-only (`.test.tsx`, no DOM render): calls
`DashboardLayout` directly and inspects the returned element tree,
asserting `resolveVendorName`'s result — not the local `vendors.name`
read — reaches `DashboardNav`'s `accountLabel` prop (via `accountLabel()` from `@merqo/ui`, with the email local part as fallback), plus the `DashboardTour`
`seen` prop and the durable tour-seen stamp described below (stamps when
`tour_seen_at` is null/missing, doesn't re-stamp once it's already set).

`layout.tsx` also reads `vendors.tour_seen_at` and renders
`@/components/dashboard-tour`'s `DashboardTour` (own README), passing
`seen={!!vendor?.tour_seen_at}`. Since this layout wraps every
`/dashboard/*` page, it also calls `@/lib/tour-prefs`'s `stampTourSeen`
directly, synchronously, as part of this request whenever `tour_seen_at`
is unset — the durable half of the onboarding-tour "stamp on start" fix
(#38). `tour-actions.ts` — `markTourSeen()`, a `'use server'` action
wiring the same `stampTourSeen` to `dashboard-tour.tsx`'s client-fired
`onFirstSeen`. That client path is fire-and-forget and can be aborted by a
hard navigation before it lands — `@merqo/ui`'s `DashboardNav` renders nav
links as plain `<a>` tags, and the tour's own steps spotlight real
dashboard nav links, inviting exactly that click mid-tour — so
`layout.tsx`'s own synchronous call (which imports `stampTourSeen`
straight from `@/lib/tour-prefs`, not through this Server Action, to avoid
crossing a client/server serialization boundary) is what actually makes
the "stamp on start" fix durable. `tour-actions.test.ts` — unit tests for
`markTourSeen`'s update payload, its no-op when signed out, and its
log-not-throw on failure. `dashboard-nav.dom.test.tsx`'s account-menu-order
test now expects a "Theme · System" entry, matching `@merqo/ui` v0.19.0's
collapsed theme submenu.

`layout.test.tsx` also covers the signed-out redirect and ignores an avatar URL
that is not a string.

## Boundary and coverage

Dashboard tests assert session and preference ownership in addition to navigation rendering. The tour stamp is cosmetic and best-effort: read or write failures must not block dashboard navigation. Product writes remain session-scoped server actions and constrained database functions.

The layout renders `DashboardTour` with `renderTourExample()` markup (trusted constant example markup using the stock indicator tokens) as `exampleIndicator`. The client tour retains lazy step construction and seen-state persistence.

The layout owns the page's vertical padding (`px-5 py-7`); pages add none of their own. Page titles come from the root `%s | StockKit` template. The nav shows Overview, Products and Reports, and no vendor subtitle.

`dashboard-nav.tsx` takes a required `accountLabel` (shown as the account menu trigger label), `signOutAction` (server action, redirects to `/login`), `getHelp` and `onFeedbackSubmit` from `@/components/account-menu-wiring`, shared with the landing account menu.

The dashboard account menu passes `textSizeKey="stockkit:scale:dashboard"`, which adds the shared "Text size · 100%" submenu under a "Preferences" label (preset radio list, 75-200%) and applies the saved root font scale. The landing menu does not get it.

## Festive decorations

During a festival run (Singapore dates, picked by `@merqo/ui`) `layout.tsx` shows `FestiveStrip` under the nav and `FestiveBackdrop` below the page content, and `dashboard-nav.tsx` hangs `FestiveMotif` beside the wordmark and turns on the account menu's `festiveSwitch`. The layout passes one `now` to all of them so they are in the server HTML. Outside a run they render nothing. Admin and customer-facing pages do not use this layout, so they stay plain.

`main` is a flex column so the backdrop can take the room left over, and goes back to a block in print. A page that returns a root centred with `mx-auto` also needs `w-full` (`PageContainer` has it).

`layout.dom.test.tsx` renders the layout to cover the decorations; it and `dashboard-nav.dom.test.tsx` pin the clock in season and out.
