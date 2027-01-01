# Changelog

## [Unreleased]

### Fixed

- Text shows in Lato as intended instead of the device's system font. Headings styled with Fraunces show it too; they also fell back to the system font. Numbers in the monospace font look as before. Lato has no medium or semibold weight, so medium labels look regular and semibold ones bold. Two unused Lato weights are no longer downloaded.
- The landing header fits narrow phones with the new fonts and keeps the same margin on both sides: below 400px the wordmark is smaller and the button reads "Join waitlist"; on the narrowest phones the wordmark, button and Sign in link tighten a little more.

### Changed

- A source comment on the Telegram alerts card moved so the release passes the Comments gate. Nothing changes on screen.
- The last alert time on the Telegram alerts card is shorter and in smaller text, so it stays beside the buttons on desktop: an alert from the last 183 days shows no year, also across New Year, and an older one shows the year and no time.
- The Telegram alerts card on Profile is cleaner: the last alert sits at the bottom beside "Send test" and Disconnect, the description shows only when there is no alerts row, and the row reads "When a product is low or runs out. Quiet from 10 pm to 8 am."
- Re-pinned `@merqo/ui` to v0.92.0 (commit `8ae7ab8`) for that card. On a narrow card, "Send test" and Disconnect share the full width, and Disconnect is red.
- Development harness moved from templateCentral 7.2.2 to Protostar 9.0.2: git hooks run on lefthook, CI runs the Protostar merge gates, and the Docker image no longer needs corepack.
- The Terms and Privacy pages render on the server, so their text and the Markdown renderer are no longer sent to the browser. The pages look the same.
- Staff `/admin` uses the screen width. The overview shows vendors needing a look with the reason, key numbers (with movements in the last 7 days), recent movements as a table and vendor counts by status. The vendor list adds Why and Last movement columns.
- The Telegram connection and low-stock alerts on Profile are one card under the social links.
- The Telegram alerts card on Profile matches the other cards: one low-stock alerts row with the switch on the right, then the connection at the bottom with "Send a test message" beside Disconnect.
- Re-pinned `@merqo/ui` to v0.91.0 (commit `ccc9f9e`) for that layout.
- Connect Telegram on Profile opens a pop-up with the QR code. It says the code works once, for 30 minutes, offers a new code after that, and checks the connection when you come back from Telegram.
- Re-pinned `@merqo/ui` to v0.90.0 (commit `fed8090`) for that pop-up.
- Re-pinned `@merqo/ui` to v0.89.0 (commit `93b4f1a`) for the one-card `VendorTelegramSection`.
- Re-pinned `@merqo/ui` to v0.86.0 (commit `1c8240b`) for the `AdminOverview` template, the wider admin pages and the shared `AdminLoadError`.

### Added

- A QKit page: turn on stock deduction for completed orders, link each menu item to the products it uses, see about how many more you have stock for, and check sales that had no link, ran past the count or could not be counted. `POST /api/qkit/sales-sync` lets QKit ask for the sales and low-stock alerts right after an order completes; set `STOCKKIT_SYNC_SECRET`. The FAQ no longer says StockKit does not connect to QKit.
- Database and server half of QKit sales deducting stock: once a vendor turns it on, a completed QKit order lowers the linked products and undoing the completion puts them back. Apply migration `0033` after `0032`, before this ships.
- A Reports page: how the value of your stock moved, what waste and restocking cost, and, on Pro, a stock list as at any past date with a CSV. Free shows the last 30 days; Pro adds 90 days and 12 months. Apply migration `0032` after `0031`, before this ships.
- Profile has an Alerts section: connect or disconnect Telegram, turn low-stock alerts on or off, send a test message (5 per hour) and see when an alert was last sent. The product form can mute one product's alerts. Connecting and the status check need merqo's `vendor-connect-status` route.
- On-demand mutation testing for `src/lib` (`pnpm test:mutation`, advisory), and tests for the signed-out, denied and failed-read paths that had none, including database policy checks for the admin tables and avatar storage.
- Staff `/admin`: a vendor's page links to the full activity log for that vendor, and a vendor's name in the activity log links to their page.
- Database and sending half of Telegram low-stock alerts: a product getting worse (ok to low or out, low to out) queues an alert, sent through merqo after the vendor's own stock change and by a daily `GET /api/cron/stock` at 08:00 Singapore time (a more frequent schedule needs Vercel Pro), held from 22:00 to 08:00 Singapore time. Off by default. Apply migration `0031` before this ships and set `CRON_SECRET`.
- Festive decorations on the vendor dashboard and the sign-in page during the Chinese New Year, Hari Raya Puasa, National Day, Deepavali and Christmas runs (Singapore dates): a strip under the nav, an ornament beside the wordmark and a pattern in the empty space below the content. The account menu has a per-device Subtle, Colour or Off choice while a run is on. Nothing shows outside a run, on admin pages, on customer-facing pages or in print.
- Product cost is recorded over time and every new stock movement stores a cost. A restock with a price now updates the product's cost to the weighted average, and the restock form previews it. Migration `0030` must be applied before this ships.
- Staff `/admin` on the shared portal standard: search, status filter and paging on the vendor list; a page for each vendor with key facts, what needs attention, products, recent stock movements and audit activity; action and date filters with paging on Activity; a link to merqo admin and the signed-in staff email in the header. The contract test and the access-check lint rule are on.

- `GET /api/merqo/vendor-metrics?email=`, so merqo's vendor dashboard can show a vendor's own StockKit figures: active products, products low or out of stock and, on Pro, stock movements in the last 7 days.

### Security

- Bumped transitive `js-yaml` to 4.3.3 to patch GHSA-2xrw-5p2q-h55j.
- Raised the transitive `minimatch` override to 11.0.25 (GHSA-p9q2-3w37-w9wr) and added a `qs` 6.16.3 override (GHSA-6pq8-jhm2-2vcw, GHSA-q8mj-m7cp-5q26).
- Bumped dev dependency `vite` to 8.1.7 to patch GHSA-p4f5-76q4-ffq7, where the network-exposed dev server permitted remote code execution (vulnerable `>=8.0.0 <8.1.7`).
- Pinned transitive `semver` to 6.3.2 and 7.8.6, and `minimatch` 7.x through 10.x to 11.0.10, via `pnpm-workspace.yaml` overrides to close the open Dependabot alerts. `minimatch` 11.0.10 also clears GHSA-3924-r96c-gp9w (11.0.6 to 11.0.9).
- Pinned transitive `parse5` to 8.1.1 via `pnpm-workspace.yaml` overrides to patch GHSA-wp8c-jm64-5g84, a high-severity denial of service (vulnerable `>=7.0.0 <8.1.1`), reached through `jsdom`.
- Pinned transitive `postcss-selector-parser` to 7.1.8 via `pnpm-workspace.yaml` overrides to patch GHSA-67xj-gfww-g738, a moderate-severity denial of service (vulnerable `>=7.0.0 <7.1.8`), reached through `@tailwindcss/typography`.
- Limited the CI workflow token to `contents: read`, closing the CodeQL `actions/missing-workflow-permissions` alerts.

### Fixed

- The QKit page has a gap between its description and the sales switch again, and its loading placeholder matches the page.
- The sign-in page no longer nests one `<main>` in another, which made it scroll 40px on a screen it fits.
- The signed-out landing header fits a 320px screen: below 360px the wordmark is smaller and the button reads "Join waitlist".
- The signed-out landing header no longer overflows at 375px wide: "Sign in" is a compact text link with a 44px tap target instead of a padded ghost button.
- Product actions tests import `./actions` statically instead of inside each test. A cold import of the `@merqo/ui` barrel in the first test could outlast its timeout under a full-suite run, and the abandoned `saveProduct` call then consumed the next test's mocked insert result ("saveProduct insert failed").

### Changed

- Re-pinned `@merqo/ui` to v0.85.1 (commit `3a99300`): the shared legal documents move to version 2026-12-27 (the Privacy Policy discloses the daily encrypted database backup stored on GitHub, and brand casing is aligned), so signed-in vendors re-accept them on their next sign-in. From 0.84.0, a cached current legal acceptance under 24 hours old stands when merqo gives no definitive answer.
- Bumped `@merqo/ui` to 0.84.0: the festive components, plus shared admin fixes (audit log columns line up with their values, the admin tab strip shows that more tabs are off-screen).
- A vendor whose terms acceptance was confirmed in the last 24 hours is no longer sent to the accept page when merqo gives no answer.
- Bumped `@merqo/ui` to 0.82.0 for the admin page templates, manifest and checks.
- Admin Activity shows staff by email, merqo provisioning as System and only vendor names in the Vendor column; the header link to the dashboard reads "Dashboard".
- Bumped `@merqo/ui` to 0.81.0: SkeletonReveal, Input/Textarea `showCount`, skeleton `delayMs`, StatTile `animateValue`; TabsList sliding indicator, popovers scale from their trigger, DataTable long-token wrapping, 44px PricingLadder toggle.
- Landing stock-screen mock-up text uses `text-xs` (12px) instead of 10px and 11px arbitrary sizes, and `.tour-example-label` is 0.75rem instead of 0.7rem, to meet the merqo-ui minimum text size.
- Brand display casing: kit names are PascalCase (QKit, PayKit, PrintKit, LoopKit, StockKit) and the umbrella brand is lowercase "merqo" in all copy. Re-pinned `@merqo/ui` to v0.70.0, which PascalCases kit names in the shared footer, about page and switch-kit menu.
- Living docs (root and folder READMEs, `docs/*.md`) now follow the same brand display casing.
- Governance docs (`AGENTS.md`, `DESIGN.md`) follow the same brand display casing.
- Re-pinned `@merqo/ui` to v0.73.2, which bumps the shared Privacy Policy to version 2026-12-06 (new "Order receipts by email" section, Resend as a sub-processor). Signed-in vendors re-accept it on their next sign-in.

- Re-pinned `@merqo/ui` to v0.74.0: the shared `Footer` reserves bottom space for `BackToTop` only when `reserveBackToTop` is passed. `SiteFooter` forwards the prop and the public layout, the only page group that renders `BackToTop`, passes it.
- Re-pinned `@merqo/ui` to v0.74.1: `DialogContent` and `AlertDialogContent` default to a `minmax(0,1fr)` grid column, so a wide child can no longer widen a dialog. The one local `DialogContent` (products workspace) already uses `min-w-0` children, so no source change.
- Re-pinned `@merqo/ui` to v0.80.0 (commit `30a06b5`): the founders block on the Pro card shows "Limited spots" instead of a count or end date. The plan page notice is now "Try Pro free for 30 days. Free stays free." instead of the charging-start date.
- Re-pinned `@merqo/ui` to v0.76.0 and wrapped every vendor dashboard page and loading skeleton in the shared `PageContainer`. Overview and Products use the full width; Plan and Profile use the form width (`max-w-lg`, `md:max-w-4xl`), and each has its own `loading.tsx` so the skeleton and page widths match. `src/app/dashboard/page-width.test.ts` fails on any literal `max-w-*` class in dashboard pages and skeletons.

## [0.8.0] - 2026-12-02

### Changed

- Re-pinned `@merqo/ui` to v0.68.0. In the dashboard account menu, Text size is now a submenu ("Text size · 100%") with a preset list from 75% to 200%, under a new "Preferences" label.

## [0.7.3] - 2026-12-01

### Changed

- The stock-history CSV, its download and the viewport checks in the dashboard tour and products list now use the shared `@merqo/ui` helpers (`toCsv`, `downloadCsv`, `useMediaQuery`) instead of local copies. The downloaded CSV now starts with a UTF-8 byte-order mark so Excel reads non-ASCII text correctly.

## [0.7.2] - 2026-12-01

### Security

- `next.config.ts` no longer sets its own `Content-Security-Policy` (`script-src 'self' 'unsafe-inline'`). The CSP comes only from `proxy.ts`: a nonce on per-request routes, the static policy elsewhere.
- Pinned `cross-spawn` to 7.1.2 through a pnpm override to patch the critical advisory GHSA-ghv9-86vm-4v8m (dev tooling only, via eslint).

## [0.7.1] - 2026-12-01

### Changed

- Stock mock-up font sizes on the landing page are now rem (same rendered size at 100%), so the vendor text-size adjuster scales them.

## [0.7.0] - 2026-12-01

### Added

- The dashboard account menu now has a "Text size" row so vendors can scale dashboard text, as in qkit. `@merqo/ui` is re-pinned to v0.67.0.

## [0.6.0] - 2026-12-01

### Added

- End-to-end coverage for the vendor stock flow: creating a product, logging stock in and out, the low-stock flag and overview tile, archiving, and CSV export gating (blocked on Free, downloadable on Pro). The Supabase stand-in used by the signed-in specs now keeps state, so inserts, updates and the stock-movement call are read back by later page renders.

### Changed

- The "No products yet" empty state now has an "Add your first product" button that opens the same add-product flow as the header button. The overview first-run card and its link are now covered by tests, including that it hides once a product exists. The mobile nav keeps Overview and Products only, since the nav standard puts Plan and Profile in the account menu.
- The footer now matches qkit, paykit and printkit: `layout="compact"` single row, tagline `a Merqo kit` and copyright `© 2026 Merqo`. Nothing passed a custom tagline or credit text to `SiteFooter`.
- Login follow-ups: the business-name field now sets `aria-invalid` and `aria-describedby` while its validation error shows, `completeSignup` receives the trimmed name so the stored stall name has no surrounding spaces, and the unused `loginSchema` and `LoginInput` are removed.
- The login page now uses the shared `LoginForm` from `@merqo/ui` inside `AuthShell`, replacing the hand-built form. Sign-in, sign-up (business name, then `completeSignup`), Google, forgot password and the expired-link notice behave as before, but auth errors now show inline in the form instead of as toasts. The local zod and react-hook-form wiring for this form is gone; the local auth error helper was already replaced by `authErrorMessage` from `@merqo/ui`.
- Repinned `@merqo/ui` to v0.65.1 (commit `35444a3c`), also taking in 0.65.0. Signed in, at the `sm` breakpoint and up, the landing header now sits the Dashboard link 4px from About (was 16px), so Dashboard, FAQ and About are evenly spaced. 0.65.0 removes the `PricingLadder` `founders` prop and the `FoundersOffer` type, and 0.65.1 makes `fetchPlanCatalog` read only the flat `event_pass` shape; the plan page uses none of the removed items and no kit code changed.
- Repinned `@merqo/ui` to v0.64.1 (commit `855c2fd4`). 0.64.0 adds the 2027 pricing exports (`PricingLadder`, tiers, catalog parser) and 0.64.1 makes `authErrorMessage` match rate-limit and network messages on word boundaries. No exports are removed. The plan page passes `notice="Charging starts 1 January 2027."` to `PricingLadder`, replacing the pilot notice the 0.64.x ladder no longer shows by default.
- Repinned `@merqo/ui` to v0.63.0. The unit picker's `Command` now comes from `@merqo/ui/primitives` (rows and the search row reach 44px on touch), so the local `src/components/ui/command.tsx` and the direct `cmdk` dependency are removed. `--warning`, `--gold` and `--gold-foreground` are defined in light and dark for the shared `Badge` `warning` and `gold` variants (text reaches 4.5:1). The login form stays local: it is a React Hook Form form with inline field errors and a business-name check that the shared `LoginForm` and its `signUpFields` slot do not replicate. The products workspace keeps its own `(min-width: 768px)` query because the shared `useWide` switches at 960px.
- The profile page uses `@merqo/ui`'s `Section` directly (rounded-xl flat card); the local `section.tsx` adapter and its test are removed. The legal-acceptance client passes `development` outside production so an `http://localhost` `MERQO_BASE_URL` works in dev. The archive button hover text uses `text-background` (no destructive-foreground token exists).
- Tabs, auth error copy, the reset-password form and loading skeletons now come from `@merqo/ui`; the local `tabs.tsx`, `auth-error-message.ts` and hand-built skeleton divs are removed. Tabs and reset-password controls reach 44px on touch. Reset-password errors now show inline under the form instead of a toast, and some auth error wording follows the shared copy ("Too many attempts", "Password must include ...").
- `merqoBaseUrl` and the legal-acceptance POST (client, timeout, sha256) now come from `@merqo/ui/kit-api`; the local `merqo-base-url.ts` is removed. The archive button's hover text uses `text-primary-foreground` instead of a literal white.
- The admin overview empty activity list uses the shared compact `EmptyState`.
- Buttons now come from the shared `@merqo/ui` `Button` and the local `src/components/ui/button.tsx` copy is removed. Every button keeps its compact size with a mouse and reaches at least 44px (48px for `lg`) on touch screens.
- Repinned `@merqo/ui` to v0.62.1: the About page kit copy is corrected (qkit "running in a pilot", the other kits "In build", printkit listed, the one-sign-in sentence dropped) and the shared footer and landing nav links reach 44px tap targets. The landing header, hero and closing buttons and the restock mock-up button are now at least 44px tall (`min-h-11`).
- The landing page is rebuilt as a journey on the shared `@merqo/ui` pieces: a phone-framed overview in the hero, a three-step journey (add a product, restock, see low stock), three FAQ rows and a closing call. The three-card steps grid and the benefits list are gone. The H1 is now "See what your stock is worth, and what is running low."; the old one claimed cost tracking the app does not do (it only multiplies on-hand by unit cost). Every label in the mock-ups is a string from the app, listed in `stock-labels.ts`.
- Repinned `@merqo/ui` to v0.61.1 and adopted its data shapes. Inventory value now renders with `formatMoney` ("S$30.00", was "$30.00"); the local `formatPrice` helper is removed.
- Admin activity, vendor joined dates and product movement history now use `Timestamp` and render in Singapore time instead of the browser locale. The Products column on the vendors table is right-aligned via the column `align` option.
- The root global error screen heading is now the kit default, "Could not load the app" (was "Something went wrong").

## [0.5.1]

### Fixed

- The landing page no longer renders signed out for a vendor who is signed in. The session refresh now runs on public routes too (`refreshPublicRoutes`), so an expired access token is rotated by the proxy instead of the public layout seeing no user, as loopkit and merqo already do.
- The landing nav account label now shows the stall name the dashboard shows (the shared `merqo.vendor_profile` name) instead of the account's full name. It is read without creating a profile row, and a failed read falls back to the full name, email prefix or "Account".

### Changed

- `@merqo/ui` moved from v0.59.1 (`94eb4548`) to v0.60.0 (`d9ba206c`). The Terms "Fees and billing" section changed and the legal version date was bumped, so vendors are asked to accept the updated Terms.
- The public landing nav collapses About and FAQ into a burger menu below the `sm` breakpoint, so the header stays on one line on phones. `@merqo/ui` moved from v0.58.0 (`716824ed`) to v0.59.1 (`94eb4548`).
- `/legal/terms`, `/legal/privacy` and `/legal/accept` now render the shared `LegalPage`, `legalPageMetadata`, `AuthShell` and `AcceptTermsForm` from `@merqo/ui`, with the stockkit wordmark linked home; the local `accept-form.tsx` is removed. `LegalPage` goes through a small client wrapper because the published bundle drops `LegalDocument`'s client boundary. The accept page keeps its sign-out exit (now a server-action form, so a failed sign-out no longer shows a toast) and drops the "Tick the box to continue." hint.
- The dashboard account menu now shows the stall name through the shared `accountLabel` from `@merqo/ui`, so it matches the landing nav. A blank name falls back to the email local part, then "Account". `@merqo/ui` moved from v0.57.0 (`b496faa6`) to v0.58.0 (`716824ed`).
- `@merqo/ui` moved from v0.56.0 (`9705d396`) to v0.57.0 (`b496faa6`). The root layout mounts `AppLinkProvider` with `next/link`, so the shared client components (account menu, dashboard nav, sign-in and reset forms, landing account nav) navigate client-side without a `LinkComponent` prop; the landing nav's Dashboard link now uses `next/link` instead of a plain anchor.
- `@merqo/ui` moved from v0.54.1 (`272bf23c`) to v0.56.0 (`9705d396`). The landing nav now uses the shared `LandingAccountNav` and `toNavUser`; the local `LandingAccountMenu` is gone. A signed-in vendor with no name now sees "Account" instead of "Your stall", and landing feedback is filed with source "vendor".
- `@merqo/ui` moved from v0.54.0 (`378bd898`) to v0.54.1 (`272bf23c`). The legal gate no longer caches failed legal-status checks and retries dropped idempotent requests once, which fixes the sign-in `/legal/accept` loop.
- Archiving a product now shows an Undo toast instead of a confirm dialog. The archive is saved when the toast closes without Undo, so Undo never counts against the Free plan's 20 active products.
- The admin header and tabs use `AdminShell` from `@merqo/ui`; the local `AdminNav` is gone.
- The product search box uses `SearchField` (with a clear button), the history export uses `DownloadButton`, and the sign-in and product form submit buttons use `AsyncSubmitButton`.
- `@merqo/ui` moved from v0.51.0 (`aeed30b`) to v0.54.0 (`378bd898`). Adds a `--success` colour token for the shared `DeltaPill`.

### Fixed

- Signed-in visits to the landing pages no longer return a 500. The server-rendered landing nav passed `next/link` to the client `LandingAccountNav`, which React cannot serialize; the nav now uses the library's plain anchors.
- Signed-in vendors on the public pages can now sign out: the landing nav shows a Dashboard link and the shared `AccountMenu` avatar (sign out, profile, help, feedback) instead of only a Dashboard button. Sign out in both the landing and dashboard menus now runs as one shared server action that redirects to `/login`, instead of a client-side Supabase call.

### Security

- `next` and `eslint-config-next` moved from 16.4.2 to 16.4.6, which clears GHSA-mfr8-8qww-v76h (information disclosure across root params through `use cache` and `unstable_cache`).

### Added

- `DESIGN.md` records stockkit's public-page values and the places the public pages still break the shared rules.
- The footer links to `/faq` on the public pages and in the dashboard, using `faqHref` from `@merqo/ui` v0.51.0 (pinned to `aeed30b`).
- Signup and the reset-password form now name the rule a rejected weak password broke (length, missing character types, known breach) instead of a generic message, and both show an (i) tooltip with the password requirements.
- A public `/faq` page built on the shared `FaqPage` from `@merqo/ui` (three groups, FAQ JSON-LD). The landing nav's FAQ link now goes to `/faq` and shows at every width.
- `/auth/confirm` (a page whose button posts to `/auth/confirm/verify`) so emailed auth links can verify a token hash on stockkit's own origin; a GET never consumes the token. Failures land on `/login?error=link`, which now shows an expired-link message. `/auth/callback` is unchanged.

### Fixed

- The landing page follows the shared public-page rules: step cards and the ledger preview are plain bordered `rounded-lg` surfaces with no shadow or hover lift, the benefits list and FAQ items use `rounded-lg`, the `fade-rise` entrance animation is gone, and the ledger preview shows both sample movements instead of cycling every four seconds.
- The plan page no longer shows a "Request Pro" button on Free; Pro unlocks no stockkit feature, so the request led nowhere
- The plan page highlights the Pro plan in the price ladder (the All-Access plan is inactive) and sends `MERQO_CUSTOMER_SECRET` as a bearer token on the server-side `GET /api/plans` fetch when it is set.
- The product active-cap error, the CSV download lock and the history cap notice no longer link to the Plan page or ask the vendor to request Pro; they say the feature is not available yet.

- `/about` CTA uses `Button` from `@merqo/ui/primitives` (touch-sized on coarse pointers) instead of the local button, matching the other kits. The `(public)` layout already supplies the nav and footer.

- Migration `0029` re-asserts the `vendor_avatars_vendor_*` storage write policies (never applied on staging or prod), restores `stock_movements_reason_check` to its four defined values (prod had `consumed` added by hand) and resets `service_role` on `stock_movements` to SELECT, INSERT, REFERENCES, TRIGGER so MAINTAIN from `grant all` on Postgres 17+ no longer lingers. Apply by hand to staging, then prod.

### Changed

- `@merqo/ui` repinned from v0.50.0 to v0.50.1: footer links get a 44px minimum touch height and a visible focus ring at every width, and the footer reserves bottom padding so the fixed Back to top button no longer covers them.
- Bumped `@merqo/ui` from v0.49.1 to v0.50.0 (adds `FaqPage` and `faqJsonLd`).
- Bumped `@merqo/ui` to v0.46.0: the plan page price ladder now shows a notice that Merqo is free during the pilot.
- Moved to `@merqo/ui` 0.45.1. `error.tsx`, `not-found.tsx` and `global-error.tsx` render the shared `ErrorPage`, `NotFound` and `GlobalError` with the same copy; the local popover, `FieldError` and the two dashed empty boxes in the products workspace are replaced by the shared `Popover`, `FormError` and `EmptyState`, and `FORM_LABEL_CLASS` and `FORM_ERROR_CLASS` now come from the package. The error page now shows Next's digest as a reference line, and the global error body sits in a `main` landmark.
- `/mfa` renders the shared `MfaForm` from `@merqo/ui`; the local form is now a thin Supabase adapter. Pasted codes such as "123 456" are reduced to six digits, the field gains a placeholder, the button reads "Verifying" while checking, the field is disabled while pending, non-digits are stripped as typed, the error clears when the field is edited, and a thrown network error shows the setup or wrong-code message instead of going unhandled.

## 0.5.1 - 2026-11-11

### Changed

- Bumped `@merqo/ui` to 0.44.2: the terms, privacy policy, pilot agreement and About text now describe Merqo as a personal software project with charging and incorporation conditional. The terms and privacy version is 2026-11-10, so signed-in vendors are asked to re-accept.

## 0.5.0 - 2026-11-10

### Added

- Touch targets: on coarse pointers buttons, inputs, selects, tab triggers and the dialog close button reach 44px, plus a `.tap-area` utility that grows a small control's hit area only. Reduced motion now also stops pulse, spin, float and the dialog/select/tabs enter and exit animations. The dashboard loading state is a page-shaped skeleton (`role="status"`) instead of a spinner, and outline buttons are flat (no shadow).
- `/legal/accept` has a "Sign out" exit and a "Tick the box to continue." hint on the disabled button; the plan page has a "Request Pro" button (Free only) that sends a support message, and both pages use the new local `PageHeader`.
- `/dashboard/plan` renders merqo's shared `PricingLadder` (All-Access highlighted, no Event Pass) from the public `GET /api/plans` catalog via `@merqo/ui` v0.39.0; stockkit stores no price. If merqo is unreachable the page shows the current plan and a calm "Prices are unavailable right now" note.
- `POST /api/merqo/entitlement` receives merqo's entitlement push into `stockkit.vendor_entitlements` (migration `0025`). The plan gate, `can_create_product` and the plan shown to merqo now read that cache; a paid row lapses to Free once `valid_until` passes, with no push. A stale `issued_at` is a no-op. Apply 0025 to 0027 by hand (staging, then prod) before deploying.
- Loading skeletons (`role="status"`) for `/admin` (covers overview, vendors and activity) and `/mfa`, matching the dashboard's.
- `knip.json` so `pnpm dlx knip@6.44.2` has the right entry points; findings and the sweep are recorded in `docs/meta/2026-10-24-fresh-eyes-sweep.md`.

### Changed

- Bumped `@merqo/ui` to 0.44.1: the kit-auth per-slug bucket now counts failures only, so a valid key is never blocked.
- Replaced the remaining kit-local copies of `@merqo/ui` pieces with the shared exports: `Providers`, `SegmentedControl`, `DashboardTour` server wiring, `ActionResult`, the brand icon generator, theme props, `security-headers`, `cookie-options` and `dashboard-tour.server`. The Supabase clients, session refresh, legal gate and rate limiter are thin wrappers over `@merqo/ui/supabase`, `@merqo/ui/auth` and `@merqo/ui/kit-api`.
- `proxy.ts` is now the shared `createProxy`. The nonce routes are unchanged, but matching is by whole path segment, so `/administrator` no longer gets a nonce. The matcher's file-extension dot is now escaped.
- The products filter is a radiogroup (`role="radio"`, `aria-checked`) instead of `aria-pressed` buttons.
- `merqoNoLocalCopies` is enabled in `eslint.config.mjs`.
- Re-pinned `@merqo/ui` to v0.44.0 (commit `250a4ed`): new legal text (`LEGAL_VERSIONS` 2026-11-08), so vendors re-accept the terms on next sign-in.
- `@merqo/ui` v0.39.0 -> v0.42.1. Deletes the local `PageHeader`, `Stat` and `components/ui/alert-dialog.tsx` in favour of the shared `PageHeader`, `StatCard` and `ConfirmDialog`. Visual differences: admin overview stat cards now use the shared elevated card shell (rounded corners and shadow instead of a flat bordered tile); `PageHeader` renders a `<header>` with its own bottom margin (call sites zero or override it so page spacing is unchanged); the archive confirmation stays open and shows `Archiving...` on the button until the archive call settles, instead of closing on click.
- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- Product detail: Log stock, Edit and History are tabs on desktop as well as mobile. The product form drops the Active switch (Archive covers it) and shows field errors inline, the stock form labels Quantity, shows inline errors and a "Log restock of 1 kg" submit with "Restock logged" toasts, history reads "No stock changes yet", Free history shows "Free plan keeps the last 10 changes. Pro keeps full history." with a Plan page link, the direction dot is neutral, archived products get a Restore product button on the Edit tab (still capped on Free), and "Download CSV" is a lock linking to the Plan page on Free. Product-limit and generic error copy now says what to do next.
- Admin: a "Back to dashboard" link in the admin nav, pages use `PageHeader` with consistent spacing, stat tiles and panels are flat bordered surfaces, timestamps are monospace, and missing values read "None" instead of an em dash.
- Release flow is now `feat/*`|`fix/*` -> `staging` -> `main`: PRs merge into `staging`, which deploys to `stockkit-staging.merqo.io` through Vercel's git integration, and `staging` is promoted to `main` with a merge commit. `vercel.json` enables git deploys for `staging` alongside `main`, `.github/workflows/ci.yml` also runs on pushes to `staging`, and `.github/workflows/staging-sync.yml` only fast-forwards `staging` onto `main` (the deploy-hook step and the `VERCEL_STAGING_DEPLOY_HOOK` secret are no longer used).
- Profile page: uses `PageHeader` (eyebrow "Your account") without a nested `<main>` or double gutter, sections are flat bordered cards, the field is called "Business name" everywhere, saves read "Save name" / "Save links" with matching accessible names and only the business-name save is filled, and failure toasts say which save failed.
- Dashboard shell and overview: the page header reads "Overview" (via `PageHeader`), "Needs attention" rows link to Products with a "View all (N more)" footer past five, rows read "Low at N unit", stock-status colour moves from the stat numerals to a small dot for contrast, the account menu no longer repeats the vendor name, shell padding moves into the layout, and page titles use a `%s | stockkit` template.
- Sign-in, sign-up, reset-password and two-step pages use plain sentence-case copy, call the vendor's business "Business name", and show the wordmark in the display font. Supabase auth errors map to short next-step messages via `authErrorMessage` instead of showing the raw text.
- Pin Vercel functions to `sin1` (Singapore) in `vercel.json` for data residency, matching the Supabase region.
- `vercel.json` limits git-triggered Vercel builds to `main`, so PR and branch pushes stop using the Hobby daily deployment cap. Staging still deploys through its deploy hook; ad-hoc previews come from the `vercel` CLI.
- The staging sync workflow pushes `staging` with the `merqo-staging-sync` GitHub App token instead of `GITHUB_TOKEN`, because a ruleset limits `staging` pushes to that app. The job's own token drops to `contents: read`.

### Fixed

- Migration `0006` drops each `vendor-avatars` policy on `storage.objects` before creating it, so a fresh bootstrap of the shared Supabase project no longer fails on merqo's same-named `vendor_avatars_public_read`. Existing environments are unaffected; the policy semantics are unchanged.
- Sign-in no longer loops back to /login on stockkit.merqo.io: the browser, vendor server and middleware Supabase clients now write auth cookies on `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` (`.merqo.io`), matching merqo and loopkit, instead of host-only copies whose chunks mixed with theirs. Unset locally, cookies stay host-only.
- Restored UTF-8 characters (em dashes, ellipses, arrows, bullets) that had been garbled by double encoding in the login and reset-password forms, validation messages and this changelog.
- Archived products in `/dashboard/products` show an "Archived" status (neutral dot) in the list row and detail pane instead of In stock/Low/Out; they stay listed so they can be reactivated.
- `/dashboard` creates the missing `vendors` row for a vendor signed in through merqo (the auth cookie is shared across `*.merqo.io`, so `/auth/callback` is skipped), instead of failing product creation on `products_vendor_id_fkey`.

### Removed

- Local shadcn copies `badge`, `card`, `dialog`, `input`, `label`, `select`, `switch` and `textarea` under `src/components/ui/`, plus `cn` from `src/lib/utils`: they now come from `@merqo/ui/primitives` (v0.44.0). Local `button` (flat outline variant) and `tabs` (default/line variants) stay because the shared versions differ visually; `command`, `popover` and `separator` have no shared version.
- Migration `0028` drops the prod-only `stockkit.product_components` table, `stock_movements.linked_movement_id` and the `prevent_nested_components` / `record_linked_movement` functions (SK-01). It aborts if any `linked_movement_id` is set and is a no-op where the objects never existed. Apply to staging, then prod, by hand.
- `clsx` and `tailwind-merge`; `cn` comes from `@merqo/ui/primitives`.
- `vendors.plan` (legacy `pro` rows become paid with no expiry, migration `0026`), the `stockkit.pricing` table (`0027`), `src/lib/pricing.ts`, the admin pricing form and plan toggle, and the upgrade-request CTA. `/dashboard/plan` shows no price and points to the Merqo account.
- Dead code found by knip: the unused `separator` primitive, the unused `CommandDialog`, `CommandSeparator`, `CommandShortcut` and `PopoverAnchor`/`Header`/`Title`/`Description` wrappers, unused `Vendor`, `Feedback`, `Admin`, `AdminAudit`, `EntitlementPayload`, `PasswordChangeInput`, `DisplayNameInput` and `VendorInput` types, and the exports of `buttonVariants`, `tabsListVariants` and several types that are only used in their own file.

### Security

- Harness moved to templateCentral 7.2.2: `engines.node >=24.22.1` with CI pinned to Node 24.22.1 (excludes the compromised eMudhra intermediate CAs), a fail-closed `pnpm audit --prod` deps gate (`.claude/deps-gate.sh`, expiring allowlist in `.claude/dep-audit-allow.txt`) in `security.yml`, and the strict `&&` chain fix in `block-no-verify.sh`.
- DB-backed fixed-window rate limiter (migration `0024_rate_limits.sql`, `src/lib/rate-limit.ts`). `/api/merqo/*`: 120 per minute per route and IP, fail open. Signup: 5 per hour per user and 20 per hour per IP, fail closed. Feedback: 5 per hour per user, fail closed. Profile saves: 10 per hour per user, fail closed. Apply 0024 by hand before deploying.
- `clientIp` reads `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop, never the first; `legal/accept` uses it.
- Failed bearer auth on `/api/merqo/*` logs route, reason and IP, never the token.

## 0.4.1 - 2026-11-02

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- The onboarding tour welcome reads "Welcome to stockkit." in lowercase; only the logo mark is PascalCase.

## 0.4.0 - 2026-11-02

### Security

- DB-backed fixed-window rate limiter (migration `0024_rate_limits.sql`, `src/lib/rate-limit.ts`). `/api/merqo/*`: 120 per minute per route and IP, fail open. Signup: 5 per hour per user and 20 per hour per IP, fail closed. Feedback: 5 per hour per user, fail closed. Profile saves: 10 per hour per user, fail closed. Apply 0024 by hand before deploying.
- `clientIp` reads `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop, never the first; `legal/accept` uses it.
- Failed bearer auth on `/api/merqo/*` logs route, reason and IP, never the token.

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- The public landing states readiness ("In build", "Built, not yet tried with vendors.") and publishes no pricing; the FAQ carries the pilot notice instead.
- Signed-out signup CTAs read "Join the waitlist" and link to the merqo waitlist. `/login` and `/dashboard` stay reachable directly.
- Landing and metadata copy no longer promises low-stock alerts, since nothing is sent; the dashboard flags low stock.
- A landing copy guard test renders the real sections and checks for prices, em dashes, banned words, the pricing line and the waitlist links.
- The `@merqo/ui` pin moves to v0.36.0.

## 0.3.1 - 2026-10-30

### Security

- DB-backed fixed-window rate limiter (migration `0024_rate_limits.sql`, `src/lib/rate-limit.ts`). `/api/merqo/*`: 120 per minute per route and IP, fail open. Signup: 5 per hour per user and 20 per hour per IP, fail closed. Feedback: 5 per hour per user, fail closed. Profile saves: 10 per hour per user, fail closed. Apply 0024 by hand before deploying.
- `clientIp` reads `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop, never the first; `legal/accept` uses it.
- Failed bearer auth on `/api/merqo/*` logs route, reason and IP, never the token.

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- Migration `0023_fk_indexes.sql` indexes the unindexed foreign keys the Supabase advisor flagged: `admin_audit.admin_id`, `feedback.vendor_id`, `products.vendor_id`, `stock_movements.vendor_id`. A pgTAP test (`db-hygiene.test.sql`) checks them and that every stockkit table has RLS on.
- `.claude/skill-usage.log` is git-ignored, matching the other kits (the skill-usage hook writes it locally on every skill call).

## 0.3.0 - 2026-10-24

### Security

- Nonce-based CSP (`script-src` without `unsafe-inline`) on per-request routes (`/dashboard`, `/admin`, `/mfa`, `/auth`, `/login`, `/reset-password`, `/legal/accept`), set in `proxy.ts` from `@merqo/ui/security`. Static pages get the static policy from the same builder. The `@merqo/ui` pin moves to v0.35.0. An earlier nonce attempt blocked Next's own scripts because the pages were not rendered per request; `/login` and `/reset-password` now are.
- `X-Robots-Tag: noindex, nofollow` and a disallow-all `robots.txt` on every non-production deployment.
- Admin pages and actions now require a verified TOTP second factor (`aal2`); a password-only admin session is redirected to the new `/mfa` page.
- Duplicate host-only auth cookies are cleared on every request (public paths included) instead of once behind a marker; stockkit had no cleanup before.
- The CSP allows the Vercel toolbar origin outside production. In the nonce policy the toolbar script itself stays blocked (`strict-dynamic` ignores host allow-lists), so turn the toolbar off for preview in Vercel.
- Zod parsing for the auth callback query and the legal-accept redirect.
- The 3 `select('*')` calls now list columns (`src/lib/columns.ts`).
- `no-restricted-imports` keeps the service-role client to `src/lib` and `src/app/api`; every other import states why.

### Added

- CSP e2e spec and a signed-in render smoke (against a small Supabase stand-in, so it sees empty data); CI e2e serves the production build.
- `docs/security/2026-10-24-data-inventory.md`.

## 0.2.2 - 2026-10-24

### Security

- DB-backed fixed-window rate limiter (migration `0024_rate_limits.sql`, `src/lib/rate-limit.ts`). `/api/merqo/*`: 120 per minute per route and IP, fail open. Signup: 5 per hour per user and 20 per hour per IP, fail closed. Feedback: 5 per hour per user, fail closed. Profile saves: 10 per hour per user, fail closed. Apply 0024 by hand before deploying.
- `clientIp` reads `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop, never the first; `legal/accept` uses it.
- Failed bearer auth on `/api/merqo/*` logs route, reason and IP, never the token.

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- Lint config now consumes the shared `@merqo/ui/eslint` preset (`@merqo/ui` v0.35.0): comment and directive hygiene, size and complexity limits, a ban on colour literals and the em dash in `src`. `eslint-plugin-sonarjs` 4.2.2 and `@eslint-community/eslint-plugin-eslint-comments` 4.8.1 pinned. `eslint.config.test.ts` asserts the key rules resolve to `error`.
- `LoginForm`, `ProductForm`, the vendor-activity route and `buildVendorHealth` split into smaller helpers to meet the complexity limit. No behaviour change. Em dashes removed from two user-facing messages.

## 0.2.1 - 2026-10-24

### Security

- `zod` 4.4.3 to 4.6.6 (GHSA-mrhx-c7xc-m3w5, memory exhaustion on oversized constrained collections). No code change. An override pins any transitive `zod` below 4.6.6.

- Dev tooling advisories: `vitest` and `@vitest/coverage-v8` to `4.1.12` (`@vitest/mocker` GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp), `vite` pinned as a direct dev dependency at the first patched version of its major (GHSA-587h-7wmj-h5pm and five more), `undici` override raised to `>=7.30.1`, `fast-uri` override raised to `>=4.2.3`. `@supabase/supabase-js` is now an exact pin instead of a caret range.

### Added

- Staging: Vercel `Preview` deployments use the shared staging Supabase project, and the `staging` branch is served at `stockkit-staging.merqo.io`. The README's new Staging section lists stockkit's `Preview` values and the staging-first gate for PRs that add a migration. New `scripts/staging-migrate.sh` loads migrations into staging with psql (the kits share one migration history table with overlapping version numbers, so `supabase db push` cannot). The Staging section also covers the one pre-step stockkit's load needs: merqo's `0015` creates the same `vendor_avatars_public_read` policy as stockkit's `0006`, so drop it on staging first and let `0006` recreate it. The `staging sync` workflow keeps `staging` on `main` and triggers the Vercel deploy hook. Full setup: merqo's `docs/STAGING.md`.

### Security

- `next` and `eslint-config-next` 16.3.8 to 16.4.2. next `>=16.0.0 <=16.4.0` has two critical unauthenticated remote code execution advisories, GHSA-2464-fhr4-w9xw (Image Optimization API with SVG files) and GHSA-673q-mjm6-r5xr (`use cache` functions returning typed arrays), and a high Server Actions denial of service, GHSA-p3m5-59mp-jv5r. They failed the dependency-audit job on every open PR. `pnpm audit --prod --audit-level=high` is clean again.

### Security

- DB-backed fixed-window rate limiter (migration `0024_rate_limits.sql`, `src/lib/rate-limit.ts`). `/api/merqo/*`: 120 per minute per route and IP, fail open. Signup: 5 per hour per user and 20 per hour per IP, fail closed. Feedback: 5 per hour per user, fail closed. Profile saves: 10 per hour per user, fail closed. Apply 0024 by hand before deploying.
- `clientIp` reads `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop, never the first; `legal/accept` uses it.
- Failed bearer auth on `/api/merqo/*` logs route, reason and IP, never the token.

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- Use the shared `@merqo/ui` components the way qkit and loopkit do. The unit-cost fields on the product form and the restock form are now `MoneyInput`: a cost that cannot be read as a non-negative amount is no longer accepted or flagged with an inline error, the field snaps back to the last valid amount when you leave it. The low-stock threshold and the restock cost gain an info icon (`InfoTooltip`) explaining them. The three overview tiles (inventory value, low stock, out of stock) are `StatTile` inside an `ElevatedCard`. Removed the now-unused `parseDollarsToCents` and `centsToDollarString` helpers. The dashboard already ends with the family footer and tour, so nothing changes there.
- Pin `@merqo/ui` to commit `7b386558af36a1cbf008a9b4c4073c07ffc105ba` (tag `v0.34.2`) with matching build permission. From this revision the shared `useAsyncAction` and `AccountMenu` treat a Next.js `redirect()` from an action as navigation, so a redirecting sign-out no longer flashes "NEXT_REDIRECT" under the menu item. This app signs out on the client and navigates with the router, so sign-out was not affected and nothing changes for vendors. `v0.33.0` and `v0.34.0` only add `DataCollectionNotice`, which this app does not render.
- Internal: the AI harness follows templateCentral 6.0.4. Hook commands no
  longer depend on the shell's current directory, the end-of-turn test run
  is skipped when nothing changed, the guard against skipping git hooks
  closes six gaps and reads the branch of the directory a command runs in
  (so commits from a git worktree are not blocked by the main checkout's
  branch), and the pull-request doc gates fail when the base branch is
  missing. See the dated entry in `AGENTS.md`.
- Pin `@merqo/ui` to commit `9b202ba529dfd8fecbcbb9a2cc9f37efba4bd7d4` (tag `v0.32.3`) with matching build permission. Long info tooltips now wrap inside the screen instead of staying on one line that runs off a phone, and tests that import `@merqo/ui` no longer load about 3,400 Simple Icons modules. This app renders no info icons, so nothing changes for vendors.
- Pin `@merqo/ui` to commit `a8063218e5954bef35242550070606628d79375a` (tag `v0.32.2`) with matching build permission. Every info icon now takes taps through a transparent 44px touch area on touch devices; the icon is drawn as before and nothing moves. Nothing changes for vendors here: this app renders no info icons.
- Pin `@merqo/ui` to commit `cb9dd39ab56d6bc2030d30edb7474ee8ebf60820` (tag `v0.32.1`) with matching build permission. From this revision, `Section` title tooltips and default-mode `InfoTooltip`s open on a tap as well as on hover and keyboard focus, and `StatTile` and `InfoTooltip` accept optional class overrides. Nothing changes for vendors here: this app renders no info icons.
- Expose the existing authenticated Pro CSV history export and render onboarding example HTML on the server.

- Centralize stock labels and password fields; preserve client-side back navigation and link password validation feedback accessibly.

### Added

- Playwright end-to-end smoke tests (`e2e/`, `pnpm test:e2e`): a public smoke spec and a signed-out auth-guard spec, run in CI as `e2e (public smoke)` against `pnpm dev` with dummy Supabase values. The job name and baseline match qkit, loopkit and merqo, so every kit can require the same check. `@playwright/test` is pinned to `1.61.1`. Installing it also moved one transitive dev dependency in the lockfile, `@napi-rs/wasm-runtime` from 1.1.6 to 1.2.5 (rolldown's WASM fallback binding, reached through vitest); pnpm makes the same move whenever this lockfile is re-resolved.

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- Sign-in, sign-up, reset-password and two-step pages use plain sentence-case copy, call the vendor's business "Business name", and show the wordmark in the display font. Supabase auth errors map to short next-step messages via `authErrorMessage` instead of showing the raw text.

### Fixed

- Restore the table grants on `vendors`, `products` and `stock_movements` (migration `0022`). Production never received them, so service-role reads failed with `permission denied for table vendors` and Merqo's admin console showed stockkit as down.

- Improve small brand-text and input-boundary contrast in both themes while preserving primary button fills and decorative separators.

- Desktop vendors can open the product creation form when their inventory is empty.

### Security

- DB-backed fixed-window rate limiter (migration `0024_rate_limits.sql`, `src/lib/rate-limit.ts`). `/api/merqo/*`: 120 per minute per route and IP, fail open. Signup: 5 per hour per user and 20 per hour per IP, fail closed. Feedback: 5 per hour per user, fail closed. Profile saves: 10 per hour per user, fail closed. Apply 0024 by hand before deploying.
- `clientIp` reads `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop, never the first; `legal/accept` uses it.
- Failed bearer auth on `/api/merqo/*` logs route, reason and IP, never the token.

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- Removed the unused scaffold dependency `@tanstack/react-query` and its query-core transitive dependency after source, test and tooling reference checks, reducing unused install and maintenance overhead.

- Removed unused local UI primitives, widget exports and forwarded-origin helper after reference checks; retained active components and added profile, service-client, RPC and product-detail regressions.

- The repository moved from the `cljiahao` GitHub account to the `merqo-io` organization. `@merqo/ui` now installs from `github:merqo-io/merqo-ui` at the same tag, with the lockfile and tarball URLs updated to match.
- The `secret scan (gitleaks)` CI job runs the pinned gitleaks release binary, verified against the release checksum, instead of `gitleaks-action`. The action is free only for personal-account repos and needs a paid license on organization-owned ones, so every run failed after the move to `merqo-io`. It scans the PR commits, or the pushed range on `main`.
- Bumped `@merqo/ui` to `v0.32.0`, which adds `ImageUploader`'s
  `deferUpload` mode and `commitPendingImages` (upload an image only when
  its form is saved). Nothing here adopts it: this app's only uploader is
  the profile icon, which saves the moment an image is picked, so upload on
  pick is already upload on save.
- Added the v0.32.0 tarball URL to `pnpm-workspace.yaml`'s `allowBuilds`,
  replacing the `set this to true or false` placeholder pnpm inserts on a
  bump.

### Security

- Adopt the immutable audited shared UI commit for upload lifecycle, storage URL validation and safe money parsing fixes; constrain its build permission to the locked source URL.

- Revoke service-role truncation of immutable stock audit trails. Apply migration 0021 after database validation.

- Preserve ledger ancestry and transactional opening balances; restrict vendor quantity writes to the validated stock RPC and scope profile, entitlement and administrator helpers (migrations 0018–0020). SQL regression execution remains pending the local database engine.

- Neutralize spreadsheet formulas in stock-history CSV notes and restrict new ledger entries to caller-owned products (migration 0017). Added cross-vendor SQL and CSV regressions.

- Bumped `next` to `16.3.4` (`eslint-config-next` to match) and refreshed
  `browserslist` to `4.28.9` and `baseline-browser-mapping` to `2.11.21`.
  Clears two critical Next.js RCE advisories (GHSA-p293-qw3h-jr36,
  GHSA-2xp9-vwfh-vxw4), a high `sharp`/libheif advisory (`sharp` resolves
  to `0.35.4` via next), the long-standing high `browserslist` advisory
  (GHSA-73wf-gq98-2v4g) earlier PRs merged past under admin override, and a
  moderate `baseline-browser-mapping` advisory. `pnpm audit --prod` is now
  clean at every level.
- Dropped `output: "standalone"` from `next.config.ts`. stockkit deploys to
  Vercel, which bundles functions itself and does not use the standalone
  output, and under `next` 16.3.x that config also made Vercel's build
  finalizer look for a server trace file it no longer writes there. The
  untouched scaffold `Dockerfile` still references `.next/standalone`;
  nothing builds it today, and containerizing stockkit would need that
  output re-enabled.
- Bumped `vitest` and `@vitest/coverage-v8` to `4.1.11` (from `4.1.8`).
  Clears GHSA-82fw-gwwq-j7x9 (`@vitest/mocker` path traversal / arbitrary
  file read, patched only in `4.1.11`). Full suite green, no test changes.

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- Sign-in, sign-up, reset-password and two-step pages use plain sentence-case copy, call the vendor's business "Business name", and show the wordmark in the display font. Supabase auth errors map to short next-step messages via `authErrorMessage` instead of showing the raw text.

### Fixed

- Replacing or removing a profile icon no longer leaves the old image in storage.
  `ImageUploader` names every upload randomly and nothing ever deleted the object
  it replaced, so each change orphaned one file. The save handler now deletes the
  previous avatar after a successful save, and deletes the fresh upload after a
  failed one, via a new best-effort `removeReplacedAvatar` in
  `src/lib/image-upload-adapter.ts`. It checks all three public avatar buckets,
  since all five apps share one signed-in user and one `avatar_url`, and ignores
  OAuth provider pictures. A failed save also now restores the previous avatar
  instead of showing one that was never saved.
- Bumped `@merqo/ui` to `v0.31.4`, which adds `storagePathFromPublicUrl`.
- Removed `set this to true or false` placeholder lines from
  `pnpm-workspace.yaml`'s `allowBuilds`. pnpm inserts one for each previous
  `@merqo/ui` tarball URL on a version bump, and earlier bumps committed them.
  pnpm tolerated them, so CI stayed green, but they were junk in a build-script
  allowlist.
- Bumped `@merqo/ui` to `v0.31.3`: where a browser cannot encode WebP,
  `canvas.toBlob` silently returns a PNG, which `resizeToWebp` had
  mislabelled `image/webp`. A PNG of a photo is several times larger than a
  JPEG, so image uploads on such browsers were stored larger than intended.
  It now falls back to JPEG and labels the result truthfully.
- `resizeToWebp` on a file with no dot in its name returned the whole
  filename as the extension (a file called `photo` gave `ext: "photo"`).
  stockkit's own copy had guarded this; the fix is now shared, so the other
  four kits get it too.
- `/dashboard/plan` and `/dashboard/profile` no longer 500. Both are Server
  Components passing `LinkComponent={Link}` into `@merqo/ui`'s `BackButton`,
  and a function prop can't cross the Server → Client boundary
  (`@merqo/ui` is client-bannered package-wide). The prop is optional and
  falls back to a plain `<a>`, so it's simply dropped. Same root cause as
  qkit's own production outage.
- `/legal/terms` now shows only stockkit's own Annex schedule, not every
  sibling kit's, via `@merqo/ui`'s new per-kit `getLegalDocSource`/
  `LegalDocument` scoping. `legal/accept/actions.ts`'s recorded
  `doc_sha256` now hashes that same scoped content.
- `merqoBaseUrl()`'s (`src/lib/legal-gate.ts`, `src/app/legal/accept/actions.ts`)
  hardcoded fallback pointed at `https://merqo-sg.vercel.app`, a stale,
  now-dead `.vercel.app` host — direct curl testing confirms merqo's real
  production host is `https://www.merqo.io` (it serves `/api/merqo/legal-accept`,
  `/api/merqo/legal-status`, and `/api/merqo/customer-connect-token`; the old
  host 404s on every route). `MERQO_BASE_URL` was never set as an explicit
  Vercel env override on any kit, so this fallback has been silently hitting
  a dead host in production the whole time, not just for legal-accept — any
  other kit-to-merqo call sharing this same fallback pattern. Fixed the
  literal here; the primary fix is still setting `MERQO_BASE_URL` explicitly
  in Vercel, this is defense-in-depth.

- `/admin/activity` and `/admin/vendors` returned HTTP 500 at request time:
  both are Server Components passing function props (`formatAction`,
  `DataTable`'s `columns` cell renderers and `getRowKey`) straight into
  `@merqo/ui` components, which ship as an all-`'use client'` bundle — a
  function can't cross the RSC boundary. `next build` didn't catch it
  because both routes are dynamic (`revalidate = 0`). Each page's
  `@merqo/ui` render now lives in a colocated `'use client'` wrapper
  (`activity-log.tsx`'s `AdminActivityLog`, `vendors-table.tsx`'s
  `VendorsTable`) that owns the callbacks; the pages pass only
  serializable data and stay Server Components (they still do
  `requireAdmin()` + service-role data fetches).

## 0.2.0 - 2026-08-27

- Cards were visually indistinguishable from the page background in light
  mode — the Reefer Frost rebrand set `--card`/`--popover` to the exact
  same OKLCH value as `--background`. Restored a distinct, lighter card
  treatment in light mode (`src/app/globals.css`); dark mode was already
  correct, and got a further brightness bump on top of that for even
  better contrast.
- The favicon/apple-touch-icon (`src/lib/brand-icon.tsx`) still rendered
  the old steel/cobalt-blue hex after the Reefer Frost rebrand — a real
  visible bug, not just stale docs.
- Bumped `@merqo/ui` to v0.14.1 — the kit-switcher (account menu's
  "Switch products") was sending vendors to a kit's `-sg.vercel.app`
  deployment host instead of its real `<kit>.merqo.io` domain, a
  different host from the shared-session cookie's `.merqo.io` scope —
  bouncing a switching vendor into a login loop instead of a live
  session.
- `/dashboard/plan` no longer advertises "Valuation trend reports (coming
  soon)" as a Pro perk (`src/lib/plan.ts`'s `resolvePlanView`). No such
  feature exists anywhere in the codebase or has a shipped timeline — a
  paying vendor should not be shown a promise that isn't real. Building the
  feature itself remains separate, unscheduled, out-of-scope work.
- `next.config.ts`'s `headers()` applied `X-Frame-Options: DENY` and CSP
  `frame-ancestors 'none'` unconditionally to every route, including
  `next dev` — both headers are enforced by browsers even on localhost, so
  any preview mechanism that renders the dev server via an `<iframe>` (most
  IDE preview panes do) was silently blocked. Both are now gated behind
  `process.env.NODE_ENV === 'production'`, matching this file's existing
  dev/prod branching style for `connect-src`/`img-src`/`script-src`.
  `frame-ancestors` is omitted from the dev CSP entirely rather than
  relaxed to `'self'`, since a preview pane is typically cross-origin.
  Verified live: booted real dev and prod servers and curled the actual
  response headers in each — dev has neither header, prod has both.
- The dashboard overview's "Needs attention" widget showed only a colored
  dot for each product's low/out status, with no text label — unlike
  `product-row.tsx` elsewhere, which correctly pairs the dot with a
  `STOCK_STATUS_LABEL`. Color-only status fails WCAG 1.4.1 on the
  dashboard's main glance-value widget. Added the matching text label.
- The dashboard onboarding tour re-triggered on every visit to
  `/dashboard` despite #38's "stamp on start, not finish" fix. Root
  cause: that fix's mark-seen write is fire-and-forget from the client
  (`dashboard-tour.tsx`'s `onFirstSeen`), and the tour's own steps
  spotlight real dashboard nav links — which `@merqo/ui`'s `DashboardNav`
  renders as plain `<a>` tags, not `next/link` — so clicking one, as the
  tour invites, triggers a hard page navigation that can abort the write
  before it lands, leaving `tour_seen_at` unset. `src/app/dashboard/
layout.tsx` (which wraps every `/dashboard/*` page) now also stamps
  `tour_seen_at` synchronously during its own server render whenever it's
  unset — a write that lands before the response is even sent, immune to
  any client-side navigation race. `tour-actions.ts`'s `markTourSeen` is
  refactored to share the update (`stampTourSeen`, in the new
  `src/lib/tour-prefs.ts`) with `layout.tsx` instead of duplicating it.

- The dashboard onboarding tour re-ran on every visit for vendors who
  signed up via Google OAuth, never staying dismissed. Root cause: OAuth
  sign-in (`src/app/auth/callback/route.ts`) never created a local
  `vendors` row (only the email/password sign-up flow's `completeSignup`
  did), so `markTourSeen`'s `UPDATE ... WHERE id = ...` matched zero rows
  and silently no-opped every time. The callback route now self-heals by
  upserting a `vendors` row (from the OAuth profile's name, falling back
  to a placeholder) right after a successful session exchange, with
  `ignoreDuplicates` so an existing vendor's row and stall name are never
  overwritten on a later sign-in. This also fixes downstream reads of a
  missing vendor row for these vendors (plan lookups, product creation's
  `vendor_id` foreign key).
- Session-refresh middleware (`updateSession`) now also covers `/admin`,
  not just `/dashboard` — an `/admin` visit on a near-expiry token now gets
  the same cookie-refresh treatment a `/dashboard` visit already got.
  `requireAdmin()` still independently enforces authorization; this was a
  cookie-refresh gap, not an authorization gap.
- Dashboard onboarding tour now stamps `tour_seen_at` as soon as it
  auto-runs, not when it finishes — a refresh mid-tour no longer makes
  it re-run on every dashboard load.
- Google OAuth sign-in now forces the consent screen to English
  (`hl=en`), matching the fix already shipped in paykit/merqo.
- Dashboard sticky-header styling moved from `DashboardNav` into
  `layout.tsx`'s `<header>`, matching the shared convention every other
  kit's dashboard nav already uses.
- Navbar "Get started" CTA now uses the shared `size="sm"` Button token
  (was a custom className), matching the cross-kit landing-page parity pass.
- Login page brought to cross-kit parity: wordmark resized to `text-3xl`,
  Google icon extracted into `google-mark.tsx`, and the email placeholder
  and sign-up/sign-in toggle button spacing aligned with the other kits'
  login pages.
- Browser-tab title now uses the cross-kit "Name | Tagline" Title Case
  format: "Stockkit | Inventory Tracking" (was "stockkit: inventory
  tracking").
- `.husky/lib/pre-commit.sh` used `xargs -d '\n'`, a GNU-only flag not
  supported by BSD xargs (macOS default) — broke every local commit
  touching a staged .ts/.tsx/.js/.mjs/.cjs file. Swapped for portable
  `tr '\n' '\0' | xargs -0`.
- Browser-tab title given a tagline ("stockkit: inventory tracking"), matching
  the sibling kits' "name: tagline" shape instead of a bare product name.
- Dashboard and landing navbar height, padding, and logo size now match
  qkit's spec (`px-5 py-3.5`/`py-4`, `text-3xl` logo, no fixed `min-h-16`).

### Added

- `/about` — the "Why Merqo" page, under `(public)` so it inherits the
  route group's `Nav`/`SiteFooter`/`BackToTop` chrome. Renders `@merqo/ui`'s
  new shared `AboutMerqo` component (`v0.25.0`), the same origin-story
  content every kit's own `/about` page and merqo's own render from one
  source. Linked from `Nav` and `SiteFooter`. `@merqo/ui` bump also picks
  up a "← Back" button on every `/legal/*` page and a pre-lawyer-review
  legal-wording pass (no em dashes, PDPA-accurate rights language).

- Legal-document gate. `/legal/terms` and `/legal/privacy` render the shared
  `@merqo/ui` documents (also linked from the site footer), and a signed-in
  vendor whose accepted terms/privacy versions are behind `@merqo/ui`'s
  `LEGAL_VERSIONS` is bounced to a `/legal/accept` interstitial before any
  dashboard route renders. stockkit owns no acceptance record — merqo does —
  so currency is a bearer-authed `GET /api/merqo/legal-status` call cached in
  a new `legal_check_state` TTL table (migration `0016`, 5 min, mirroring
  merqo's `vendor_sync_state`), and acceptance is two idempotent
  `POST /api/merqo/legal-accept` calls (one per doc, each hashed via
  `getLegalDocSource`). The gate fails closed: an unreachable merqo or an
  unset `MERQO_CUSTOMER_SECRET` routes the vendor to `/legal/accept` rather
  than past the gate. stockkit has no shared vendor-gate helper (unlike
  qkit/loopkit/paykit), so the check is inline in `dashboard/layout.tsx`
  right after its existing `/login` redirect. This is stockkit's first
  kit-to-merqo outbound HTTP call (`MERQO_BASE_URL`/`MERQO_CUSTOMER_SECRET`
  are new env vars — every existing merqo-facing secret here gates the
  opposite, inbound, direction). `@merqo/ui` bumped to `v0.24.0` —
  `acceptLegalTerms` forwards the vendor's real `ip`/`user_agent` (read
  via `headers()`) in both `legal-accept` POST bodies. A typed legal-name
  field was briefly required here too, then dropped again before this
  landed — a plain ToS/Privacy clickwrap doesn't need a signatory name for
  evidentiary strength beyond the existing acceptance record.
- The merqo cutover: stockkit now implements the full `/api/merqo/*`
  bearer-secret HTTP surface every other live kit already exposes
  (`src/app/api/merqo/README.md`), closing the gap that had it listed
  "live" on merqo's landing page with zero real integration.
  - `GET /api/merqo/metrics` — merqo's polling endpoint for the
    cross-kit revenue/health dashboard. `computeStockkitMetrics`
    (`src/lib/metrics.ts`) maps stockkit's inventory domain onto merqo's
    fixed `metricsPayloadSchema`: `revenue_cents_*` is money spent on
    `restock` movements (the closest revenue-like flow stockkit has),
    `gmv_cents_30d` is a live on-hand-inventory-value snapshot rather
    than a real 30d flow, and `pending_upgrade_requests` is hardcoded
    `0` (no upgrade-request flow exists — admins toggle plan directly).
  - `GET /api/merqo/vendor-status?email=` — resolves an email to
    `{active, plan}` via `resolveVendorStatus` (`src/lib/
merqo-vendor-status.ts`), mirroring qkit/paykit's own resolver.
  - `POST /api/merqo/vendor-provision` — merqo's push-provisioning
    hook. Resolves the vendor's shared stall name via the existing
    `getOrCreateVendorProfile` (`src/lib/merqo-vendor-profile.ts`)
    _before_ inserting, since `stockkit.vendors.name` is `NOT NULL`
    with no default (unlike qkit's vendors table) — a bare
    `insert({id})` would fail the constraint. A unique-violation
    (`23505`) is treated as `already_existed`, not a failure; a
    foreign-key violation (`23503`) reports 400 `Unknown user_id`.
    Logs a `merqo_vendor_provision` row via the existing `recordAudit`.
  - `GET /api/merqo/vendor-activity?email=` — the richer per-vendor
    view from `docs/business/2026-08-26-cross-kit-vendor-activity-
design.md`: `{active, plan, status, metrics, lastActivityAt}`, reusing
    `vendor-health.ts`'s `buildVendorHealth` for `status` rather than
    duplicating its triage logic. 404s a vendor who's never touched
    stockkit at all (no `stockkit.vendors` row), rather than a 200
    with empty fields.
  - `src/lib/merqo-auth.ts` (`bearerOk`/`provisionBearerOk`, reading
    `MERQO_METRICS_SECRET`/`MERQO_PROVISION_SECRET`) and
    `src/lib/list-all-users.ts` (paginated
    `supabase.auth.admin.listUsers()` wrapper) are ported verbatim from
    paykit, the closest existing template (plan-column vendor table, no
    pass/expiry concept).
- Per-vendor health triage on `/admin/vendors`: a `Status` column
  (`attention`/`stuck`/`quiet`/`new`/`healthy`, rendered via `@merqo/ui`'s
  `StatusBadge`) computed by the new pure `src/lib/vendor-health.ts` module
  — a waste-ratio anomaly (waste-reason movements over 30% of a trailing
  30-day sample of at least 5) flags `attention`; onboarding stalled or
  active-but-never-logged-a-movement flags `stuck`; 14+ silent days after
  prior activity flags `quiet`; a 3-day-old signup flags `new`; a movement
  within 14 days flags `healthy`. The vendor list now sorts most-urgent
  first (ties keep the newest signup on top), adapting qkit's
  `admin-vendor-health.ts` rank convention to stockkit's own
  products/stock-movements domain.
- `/admin/activity` — an audit-trail viewer for `admin_audit`, rendered via
  `@merqo/ui`'s shared `AuditLogTable`. Shows the most recent 100 rows
  (`set_vendor_plan`/`set_pricing`/`delete_product`), actor-resolved to a
  vendor name where the actor is a vendor (falling back to the raw
  `admin_id` otherwise), with a flattened readable rendering of each row's
  `detail` jsonb column. Linked from `AdminNav`'s tab bar alongside
  Overview/Vendors.
- Widened `admin_audit` coverage: a vendor's own product deletion
  (`deleteProduct`) is now recorded, not just admin-console actions —
  `recordAudit()` moved to a shared `src/lib/audit.ts`. New migration
  revokes `UPDATE`/`DELETE` on both `admin_audit` and `stock_movements`
  from `service_role` (kept to `SELECT`/`INSERT`), closing a real
  tampering gap at zero functional cost. Retention (5 years, matching
  IRAS) now stated in `AGENTS.md`.
- Kit switcher: the dashboard's account menu now has a "Switch products"
  submenu listing the other three live kits (qkit, loopkit, paykit), each a
  plain link to that kit's dashboard. SSO via the shared `.merqo.io` cookie
  already signs a vendor in everywhere, so this is purely in-product
  navigation — no new backend, no live per-vendor filtering (every kit's
  dashboard already handles a signed-in vendor gracefully even without that
  kit's own vendor row). Via `@merqo/ui`'s new `switchKits` prop on
  `DashboardNav`/`AccountMenu`, bumped to v0.13.0.
- Admin-editable pricing: a new single-row `stockkit.pricing` table
  (migration `0014_stockkit_pricing.sql`, public-read RLS, service-role-only
  writes) replaces the hardcoded `PRO_PRICE` constant on the vendor plan
  page. Admins can now change the Pro price live from `/admin`'s new
  Pricing section — no redeploy — via `@merqo/ui`'s new `PricingForm`
  component and a new `setPricing` server action.
- `src/lib/stock.test.ts` — boundary-case coverage for `stockStatusFor`
  (core shared ok/low/out stock classification, previously untested).
- templateCentral 5.13.0 comment-hygiene enforcement layer: a live
  `PostToolUse` hook (`.claude/hooks/post-edit-comment-check.sh`,
  feedback-only), a warn-only husky pre-commit check
  (`.husky/lib/comment-hygiene.sh`), and a CI job (`comment-hygiene`,
  scoped to added lines only) — alongside the existing static ESLint
  gate (`no-inline-comments`/`sonarjs/no-commented-code`).

- Merqo-team admin console at `/admin` (ported from loopkit's proven
  admin-console pattern, adapted to stockkit's vendors/products/
  stock_movements domain): a gated overview page (vendor/product/plan
  totals plus a cross-vendor recent-activity feed) and a vendors page
  with a per-vendor Free/Pro plan toggle. Backed by migration
  `0013_stockkit_admin.sql` (`admins` allow-list, `is_admin()`,
  `admin_audit` log — no self-elevate UI, bootstrap the first admin by
  SQL). Added the shadcn `Badge` primitive via the CLI (previously
  missing from this repo).
- `BackToTop` scroll-to-top button on the landing page (ported from qkit).

### Security

- DB-backed fixed-window rate limiter (migration `0024_rate_limits.sql`, `src/lib/rate-limit.ts`). `/api/merqo/*`: 120 per minute per route and IP, fail open. Signup: 5 per hour per user and 20 per hour per IP, fail closed. Feedback: 5 per hour per user, fail closed. Profile saves: 10 per hour per user, fail closed. Apply 0024 by hand before deploying.
- `clientIp` reads `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop, never the first; `legal/accept` uses it.
- Failed bearer auth on `/api/merqo/*` logs route, reason and IP, never the token.

### Changed

- Products page: `PageHeader`, an All / Low / Out / Archived filter, name search, an "N of 20 active" meter on Free, one responsive Add button, an empty state inside the two-pane layout, no nested scroll, `aria-pressed` on the selected row and "Low at N unit" copy. `?product=<id>` preselects a product; overview "Needs attention" rows link to it. "All" now lists active products only; archived products sit under Archived.
- Bumped `@merqo/ui` to `v0.31.2`, which drops the package-wide
  `"use client"` banner in favour of per-module directives. Plain-data
  exports are now real values in a Server Component instead of
  client-reference stubs — the root cause of the 2026-09-18 RSC crashes.
- Adopted four primitives promoted into `@merqo/ui` v0.31.0, deleting the
  stockkit copies: `safeRedirectPath` and `resizeToWebp` (were
  `src/lib/safe-redirect.ts` / `image-resize.ts`), `BackToTop` (was
  `src/components/landing/back-to-top.tsx`) and `GoogleMark` (was
  `src/app/(auth)/login/google-mark.tsx`). Each was duplicated in four or
  five repos with no intentional difference.
- `SiteFooter` is now a thin adapter over the shared `Footer` rather than
  its own copy of the same layout. The shared component gained
  `showSignIn` and `copyright` props for this.
- `BackButton`, `ElevatedCard`, `SOCIAL_LINK_FIELDS`/`SocialLinksFields` now
  come from `@merqo/ui` (bumped to v0.29.1) instead of a stockkit-local
  copy — each was confirmed byte-identical or near-identical to qkit's own
  version before promoting, no behavior change intended. Dropped the
  now-unused `@icons-pack/react-simple-icons` direct dependency.
- Bumped `@merqo/ui` to `v0.30.0`.
- Onboarding tour's Products step now explains what actually
  distinguishes a Restock, Waste, and Adjustment log entry (always adds,
  always subtracts, or picks either direction) instead of just naming
  the three reasons.
- `@merqo/ui` bumped to v0.22.1: `/admin/vendors`' table now renders through
  the shared `DataTable` component instead of a hand-rolled `<table>` —
  same columns, formatting, and plan-toggle action.
- Bumped `@merqo/ui` to v0.20.0: the admin overview's `Stat` tile now
  wraps the new shared `StatTile` content instead of a fully local
  implementation — no visible change, stockkit's own `ElevatedCard` shell
  and `font-mono` value convention are unchanged.
- Bumped `@merqo/ui` to v0.19.0: the theme control now sits behind a
  collapsed "Theme · {current}" submenu instead of three always-expanded
  radio options.
- The onboarding tour's "example product" stock-status pill now renders
  the real `StockStatusIndicator` component instead of a hand-copied
  color — the hand copy had already drifted into a real bug, showing the
  primary color for a "Low stock" pill when this repo's own convention
  reserves green/amber/red exclusively for stock status. Also extracted
  `StockStatusIndicator` (new `src/components/stock-status-indicator.tsx`)
  out of three previously-duplicated inline copies (`product-row.tsx`,
  `product-detail.tsx`, the overview page).
- Fixed the spec-doc link this added to `src/components/README.md` — was
  one directory level short of the workspace root.
- Onboarding tour copy: no more em dashes, richer Products-step copy
  covering restock/waste/adjustment logging, and an example product-row
  preview on the first step.
- Brand theme: `globals.css`'s color tokens replaced with "Reefer Frost"
  (chilled cyan-teal primary, frost-grey paper, crate-stamp crimson on
  destructive/attention actions), light and dark, across the full
  shadcn token set. Purely cosmetic — no component/behavior change.
- Kit switcher now sources its "Switch products" entries from `@merqo/ui`'s
  new centralized `KIT_FAMILY` registry via `getSwitchKits('stockkit')`,
  replacing the locally hardcoded `SWITCH_KITS` array in
  `dashboard-nav.tsx`. Same three kits, same URLs — this is a pure refactor
  so that adding a future live kit only requires updating `@merqo/ui`, not
  every kit's own `DashboardNav` wrapper. Bumped `@merqo/ui` to v0.14.0.
- Pro's monthly price rises from $14/mo to $19.99/mo, seeded directly on the
  new `stockkit.pricing` table (see Added, above). Rationale and comparator
  research: `docs/business/2026-08-15-per-kit-pricing-rationale.md`.
- Bumped `next`/`eslint-config-next` floors to `^16.2.12` (`eslint-config-next`
  was actually still at a stale `^16.2.6` floor, well behind `next`'s own
  `^16.2.11`). `pnpm install` resolved both to the current `16.3.1` under
  the existing caret-floor pinning model. `pnpm check`, `pnpm test`, and
  `pnpm build` all verified clean against the resolved version.
- Harness re-synced to templateCentral v5.15.0 (was v5.11.0). Cross-checked
  the 5.11.0→5.15.0 CHANGELOG against actual code instead of blindly
  overwriting: `.claude/settings.json`'s hook commands moved from a
  shell-string `command` to the exec-form `command`+`args` pair (avoids
  shell-quoting); `permissions.deny` build-artifact reads gained the
  `./**/`-anchored form (`dist/**`/`.turbo/**` were previously unguarded
  entirely). Everything else — hook script bodies, comment-hygiene
  patterns, the CI workflow, `.gitleaks.toml`, the husky git-hook layer —
  was already byte-identical in intent to 5.15.0 canonical; no changes
  needed. `.claude/.harness-base/` (the 3-way-merge base for future
  re-syncs) never existed for this repo; created from the current seeded
  files. `.claude/verify-harness.sh`/`regen-harness.sh` intentionally keep
  their Windows-safe `git show HEAD:` hashing (not the plugin's raw
  disk-read canonical) — that divergence predates this pass and fixes a
  real CRLF false-positive on `core.autocrlf=true` checkouts.
- `eslint.config.mjs` now extends `sonarjs.configs.recommended` (268 rules)
  instead of wiring up only `sonarjs/no-commented-code` by hand — adds
  bug-pattern, security, and code-smell coverage across the app. The
  recommended config ships `no-commented-code` at `off`; overridden back to
  `error` to keep this repo's comment-hygiene house rule. Scoped overrides:
  `src/components/ui/**` (generated shadcn primitives) turns off
  `sonarjs/prefer-read-only-props`; test files turn off
  `sonarjs/no-hardcoded-secrets`/`sonarjs/no-clear-text-protocols` so fake
  fixtures don't false-positive. Fixed every real finding surfaced: five
  nested ternaries extracted into named helper functions, one function's
  cognitive complexity reduced by extracting the reactivation-cap check out
  of `saveProduct`, a redundant `void` operator removed, a floating-point
  `toBe` assertion switched to `toBeCloseTo`, a generic length assertion
  switched to `toHaveLength`, and the `error.tsx` boundary component renamed
  off `Error` (was shadowing the global).
- Second frontend-design/impeccable critique pass: the app's dark theme
  (a full `.dark` palette in `globals.css`, already wired for every
  semantic color token) was completely unreachable — no toggle and no
  OS-preference detection ever applied the `.dark` class, so `ThemeToggleButton`
  sat unused and every vendor got the light theme regardless of device
  setting. `ThemeProvider` now defaults to `defaultTheme="system"` (was
  hardcoded `"light"`), so the OS/browser preference applies on first
  visit; `ThemeToggleButton` (rebuilt on shadcn's `Button` for nav-bar
  sizing) is now wired into the public nav's `end` slot as a manual
  override — the only reachable spot for it, since `DashboardNav` is a
  `@merqo/ui` shared shell with no free slot, though the choice persists
  via next-themes' localStorage to every route including `/dashboard`.
- Display font switched from Space Grotesk to Fraunces (the shared
  family display face — see
  `docs/business/2026-08-13-typography-family-standard.md`). qkit
  already used Fraunces; this brings stockkit in line with the rest of
  the family now that cross-kit SSO means vendors move between kits
  under one identity, so a per-kit display face reads as a seam rather
  than a feature. Body (Lato) and mono (Geist Mono) fonts are unchanged.
  The brand-icon mark's font fallback also switched from the system
  sans-serif stack to the Georgia serif stand-in, matching Fraunces
  being a serif.
- Design pass from a completed frontend-design/impeccable critique:
  hero headline is now the actual value proposition instead of a
  restated wordmark; the gradient wordmark treatment is now used
  consistently across the public nav, dashboard nav, and hero;
  Benefits reads as a distinct bordered list instead of a near-clone
  of How-it-works' card grid; the unit field is now a shadcn
  Command+Popover combobox instead of a raw `<datalist>`; and a
  small ledger type-scale (lg/md/sm) replaced ad hoc per-screen
  sizing on the overview stats, product detail, and product rows.
- Bumped `@merqo/ui` to v0.10.1: `AccountMenu`'s `FeedbackSheet`/`HelpSheet`
  submit button is no longer flush against the Sheet's bottom edge (the
  `SheetFooter`'s vertical padding is restored). Also pulls in v0.10.0's
  additive, opt-in `LinkComponent` prop on `DashboardNav`/`AccountMenu`
  (defaults to a plain `<a>`, unused here for now). No code changes beyond
  the dependency bump.
- Bumped `@merqo/ui` to v0.9.0 and adopted its new `LandingNav` shell for
  the public landing nav. The nav moved from `Navbar`
  (`src/components/layout/navbar.tsx`) to `Nav`
  (`src/components/landing/nav.tsx`), matching every other Merqo kit's
  file/export naming — stockkit's public nav was the only structural
  outlier across the kit family (`z-50` instead of `z-20`,
  `bg-background/80` instead of `/85`, padding on the inner `<nav>`
  instead of the `<header>`); delegating to `LandingNav` fixes all three
  automatically. `DashboardNav`'s header also picked up an internal
  `mx-auto max-w-7xl` wrapper from the same `@merqo/ui` bump, for free.
- Dashboard content width standardized on Tailwind's `max-w-7xl`
  (1280px), matching qkit/loopkit/paykit. Replaced the stockkit-only
  `.max-w-site` utility (`max-w-[1184px]`, now removed from
  `src/app/globals.css`) and consolidated the width/horizontal-padding
  container into `src/app/dashboard/layout.tsx`'s `<main>` — individual
  dashboard pages (`(overview)`, `products`, `plan`) no longer own their
  own width wrapper, only their own vertical padding.
- Migrated onto the shared `@merqo/ui` component package (v0.8.1):
  `useAsyncAction`, `Section`, `ImageUploader`, `DashboardTour`,
  `TwoColumnSections`, and the composed `AccountMenu`+`DashboardNav` are
  now thin adapters over the shared components, matching qkit's
  migration. `feedback-form.tsx`/`support-form.tsx` and their
  `<SentConfirmation>` success card (added below, in the same
  Unreleased batch) are removed entirely — `AccountMenu`'s built-in
  `FeedbackSheet`/`HelpSheet` now own that UI, closing on submit rather
  than showing a persistent "sent" card. The local `tour.css` popover
  theming is also removed — `DashboardTour` now generates the same
  scoped rules at runtime from this app's own CSS custom properties.
  `InfoTooltip` was evaluated but has no stockkit call site to migrate
  (no existing tooltip usage).
- `feedback-form.tsx`/`support-form.tsx` now use the shared
  `useAsyncAction` hook instead of hand-rolled `useTransition` +
  try/catch, and share a new `<SentConfirmation>` component for their
  post-submit success card. Also dropped both forms' stale "designed to
  be mounted in a Sheet ... later task" doc comments now that
  `dashboard-nav.tsx` has had them wired up for a while.
- `SiteFooter` rebuilt to match qkit's exact single-row footer layout
  (wordmark, tagline, copyright, sign-in link as flex siblings), dropping
  the inverted dark `bg-foreground`/`text-background` treatment for a
  plain `border-t`. The sign-in link is now an opt-in `showSignIn` prop
  (on only for the public layout, off for the dashboard's reuse of the
  same footer). The bottom call-to-action band above it was also
  removed — qkit's landing page never had one.
- Migrated git hooks from lefthook to husky — lefthook's unsigned
  `lefthook.exe` is unconditionally blocked by Windows Smart App Control on
  this machine; husky has no native binary. Same checks, same rigor.

- **chore:** templateCentral 5.12 migration health-check fixes: `package.json`'s
  `prepare` script now tolerates a missing `.git` (`lefthook install || true`,
  fixes Docker builds where `.dockerignore` excludes `.git`); fixed a lowercase
  `docs/constitution.md` reference in `.claude/settings.json`'s `permissions.ask`
  to match `protect-files.sh`'s canonical uppercase `docs/CONSTITUTION.md` (no
  constitution file exists yet, but this closes a latent case-sensitivity trap
  for whenever one is added); removed the unused, unwired `.claude/hooks/verify.sh`
  leftover; bumped the `pnpm/action-setup` action pin to v4.4.0 in `ci.yml` and
  `security.yml`.
- Added a Free/Pro vendor tier. `vendors.plan` (migration
  `0009_vendor_plan.sql`, defaulting to `'free'`) drives a shared
  entitlement model in `src/lib/plan.ts` (`ENTITLEMENTS`/`normalizePlan`),
  which gates three things: new products are capped at 20 active on Free,
  stock-movement history is trimmed to the last 10 rows per product, and
  CSV export of the ledger is Pro-only. A new `/dashboard/plan` page (linked
  from the account menu) shows the vendor's current tier and what it
  entitles them to, with an "Ask us to upgrade to Pro" CTA that files a
  `billing` support message — there's no self-serve billing yet, Pro is
  granted manually.
- **Security:** closed a plan-escalation hole the tier work opened
  (migration `0010_vendor_plan_grants.sql`). `0001` granted `authenticated`
  table-level INSERT/UPDATE on `vendors`, and the `vendors_self_*` RLS
  policies only check row ownership, never which columns are written — so
  any signed-in vendor could `from('vendors').update({ plan: 'pro' })`
  straight from browser devtools and self-grant Pro, making the whole tier
  system bypassable. Both grants are now **column-level**
  (`UPDATE (id, name, tour_seen_at)`, `INSERT (id, name)`), which is the only
  construct that actually restricts a column — Postgres can't carve one out
  of a table-level grant, so a `REVOKE UPDATE (plan)` on top of one is a
  silent no-op (the same trap qkit hit and fixed in its `0042`). `plan` is
  now writable only by `service_role`. `vendors_self_update` also gained the
  `WITH CHECK` it was missing, so its row can't be re-pointed at another
  auth user.
- **Security:** the Free plan's 20-active-product cap is now enforced in
  Postgres, not just in the `saveProduct` server action (migration
  `0011_product_limit_rls.sql`). The action-only check was skippable by
  calling `from('products').insert(...)` directly from the browser client.
  `products_vendor_all` (`FOR ALL`) is split into per-command policies so
  INSERT can be gated on a new `stockkit.can_create_product()`
  `SECURITY DEFINER` function; the server action's check stays as the
  friendly-error fast path. That policy check alone is not enough, though —
  an RLS `WITH CHECK` runs per row against the statement's own snapshot, so
  rows inserted earlier in the same statement are invisible to a later row's
  check and a single `insert([...30 rows])` from the browser sailed past the
  cap 30 times over. The cap is therefore really guaranteed by a new
  statement-level trigger (`products_enforce_active_cap`, `AFTER INSERT`
  with a transition table) that recounts each affected vendor's true
  post-statement total and rejects the whole statement if it is over —
  under a per-vendor advisory lock, which closes the concurrent-insert
  variant of the same bypass too. Also fixed the function grants: `stockkit`
  is a PostgREST-exposed schema and functions default to `EXECUTE` for
  `PUBLIC`, so `can_create_product` was a live
  `POST /rest/v1/rpc/can_create_product` oracle telling anyone whether an
  arbitrary vendor was on Pro or under their cap; it is now granted to
  `authenticated` only, and the two supporting functions to no one. New
  pgTAP assertions in `supabase/tests/rls.test.sql` cover both migrations
  against a real Postgres, including the multi-row batch.
- **Security:** closed the reactivation half of the same cap bypass, left
  open on purpose by `0011` (migration `0012_product_reactivation_limit.sql`):
  create 20 active, deactivate one, insert a replacement, then reactivate
  the deactivated one — 21 active, repeatable. `saveProduct`'s update branch
  had no cap check at all on this path before now. Same two-layer shape as
  `0011`, adapted for `UPDATE`: a `BEFORE UPDATE FOR EACH ROW` trigger
  compares `OLD`/`NEW.is_active` directly (an RLS `WITH CHECK` can't see
  `OLD`, so it can't tell a reactivation apart from an ordinary edit to an
  already-active product); it turns out to already catch a same-statement
  batched reactivation too, since (unlike RLS's `WITH CHECK`, evaluated per
  row against one fixed statement-wide snapshot) a row-level trigger runs
  live SQL and Postgres advances the command counter between rows of the
  same statement. An `AFTER UPDATE FOR EACH STATEMENT` trigger with `OLD`/
  `NEW` transition tables backstops it regardless, closing the
  concurrent-transaction race the row-level trigger can't see (two sessions
  each reactivating one product at once) — the same reason `0011`'s insert
  side takes a per-vendor advisory lock. `saveProduct` also gained a
  matching app-level check.
- `vendorEntitlement` (`dashboard/products/actions.ts`) now logs a failed
  plan lookup instead of swallowing it. It still fails closed to Free —
  the right default — but a transient DB error silently downgrading a
  paying Pro vendor (capped products, truncated history, no CSV export)
  used to leave no trace at all.
- `DashboardNav`'s mobile burger toggle now uses the shadcn `Button`
  (`variant="ghost" size="icon"`) instead of a raw `<button>`, and its
  mobile links panel is now an absolutely-positioned, backdrop-blurred
  overlay with a tap-away scrim that dismisses it on outside click —
  both ported from qkit's equivalent component, for cross-product UX
  consistency.
- Ported qkit's `BackButton` component (`src/components/back-button.tsx`)
  and switched the profile page's "← Dashboard" text link to use it, for
  a consistent hit target/hover affordance instead of a plain underlined
  link.
- Backfilled missing `README.md`s for `src/app/actions/`,
  `src/components/ui/`, and `.claude/` — three folders that had drifted out
  of the readme-coupling convention followed everywhere else in the repo
  (and across the other Merqo kits). No code changes.
- Added a dashboard onboarding tour (`@/components/dashboard-tour`, ported
  from qkit): a `driver.js` overlay that auto-runs once on a vendor's first
  login and is replayable anytime via a floating "?" button. Seen-state is
  tracked server-side (`vendors.tour_seen_at`, migration
  `0008_vendor_tour_seen.sql`, stamped via the new `markTourSeen` server
  action) rather than `localStorage`, so it's consistent across devices.
- Added `supabase/seed/starter-inventory-prod.sql` — a manual, idempotent
  demo seed script (6 products spanning all three stock statuses + an
  11-row stock-movement ledger) for showcasing stockkit against a real
  hosted vendor account.
- `DashboardNav`'s stall name now comes from the shared
  `merqo.vendor_profile.stall_name` (via a new `resolveVendorName`
  helper), not stockkit's own local `vendors.name` column — matching
  `profile/page.tsx`'s existing source of truth (and qkit's/loopkit's own
  cutover to the same pattern). A vendor whose stall name only lived in
  the shared table — e.g. it was set from another Merqo kit, or they
  signed up via Google OAuth, which never creates a local `vendors` row
  at all — saw the "Your stall" fallback in the nav forever, even though
  the profile page showed their real name.
- `unit_cost_cents` (`productFormSchema`/`stockMovementFormSchema`) is now
  capped at `MAX_MONEY_CENTS` ($10k), matching qkit's fat-finger guard rail
  on every money field — previously unbounded, so a stray extra digit while
  typing a unit cost had nothing stopping it from saving.
- Added `supabase/migrations/0007_rls_select_auth_uid.sql`, retrofitting
  every `stockkit`-schema RLS policy (`vendors`/`products`/
  `stock_movements`/`feedback`) to wrap `auth.uid()` in a scalar subquery
  (`(select auth.uid())`), matching qkit's own retrofit — Postgres
  re-evaluates a bare `auth.uid()` once per row instead of once per query,
  Supabase's documented `auth_rls_initplan` linter warning. Row-level
  isolation is unchanged.
- Added `formatPrice` (`src/lib/schemas.ts`) — a locale-formatted currency
  helper (`Intl.NumberFormat`, matching qkit's/loopkit's `en-SG`/`SGD`
  convention) for read-only money display. The dashboard's "Inventory
  value" stat was using `centsToDollarString` — the plain-decimal helper
  documented for form inputs/CSV, not display — via a hardcoded `$`
  prefix, so it never got thousands separators.
- Added `test/setup.ts` as Vitest's global `setupFiles` entry (matching
  qkit's/loopkit's setup), and removed the per-file `afterEach(() =>
cleanup())`/`ResizeObserver` stub boilerplate it now duplicated across
  19 `.dom.test.tsx` files. Also added `@testing-library/jest-dom` as a
  dependency and wired its matchers in — stockkit had none available
  anywhere before this.
- `eslint.config.mjs` now turns `no-inline-comments`/`sonarjs/no-commented-code`
  off for `**/*.test.{ts,tsx}`, `**/test/**`, and `scripts/**`, matching
  qkit's/loopkit's carve-out — table-driven test fixtures routinely need a
  short trailing note, which the app-code-focused gate would otherwise
  block. Its `ignores` list also gained `coverage/**` and `supabase/**`,
  matching siblings.
- Added `supabase/config.toml` — it was missing entirely, so `supabase
start` fell back to exposing only the `public` schema to the Data API.
  Every Supabase client in `src/lib/supabase/` is scoped to `{ db: { schema:
'stockkit' } }`, so every query the app makes would have been rejected as
  schema-not-exposed against a freshly-started local Supabase — the local
  dev flow this project's own README/AGENTS.md describe as "the only way to
  exercise this app at all" was unusable as committed. Also enables the
  `google` external auth provider (needed for `login-form.tsx`'s "Continue
  with Google" button to work locally) and documents the two env vars it
  reads in `.env.example`. Added a `supabase/README.md` explaining both.
- `src/components/layout/providers.tsx` no longer instantiates a live
  `QueryClient`/`QueryClientProvider` — it was leftover scaffold wiring with
  zero `useQuery`/`useMutation` call sites anywhere in the app, contradicting
  AGENTS.md's own "not wired in" description. Now matches qkit's/loopkit's
  `providers.tsx`, which only wrap `Toaster` (and, for qkit, `TooltipProvider`
  where it's actually used — stockkit has no `Tooltip` usage, so it's
  omitted here too).
- `dev` now runs with `--turbopack` (matching qkit/loopkit's script) and
  `next.config.ts`'s Content-Security-Policy is hardened to match qkit's
  full policy (`default-src`/`script-src`/`img-src`/`connect-src`/etc.,
  env-aware for local Supabase vs. hosted) instead of the near-unrestricted
  baseline (`frame-ancestors`/`base-uri`/`object-src` only) it shipped
  with — `images.remotePatterns` also gained `*.googleusercontent.com`
  since Google OAuth populates `user_metadata.avatar_url` with a
  googleusercontent URL before a vendor ever uploads their own.
- The try/catch-on-thrown-error pattern fixed in `profile-form.tsx` earlier
  is now applied everywhere else a client component calls a server action
  or `supabase.auth`/`supabase.from(...)` directly: `login-form.tsx`
  (Google sign-in, sign-in/up, password-reset send), `reset-password-form.tsx`,
  `feedback-form.tsx`, `support-form.tsx`, `dashboard-nav.tsx`'s sign-out
  (which previously didn't even check the _returned_ error, let alone a
  thrown one), and `product-form.tsx`/`stock-log-form.tsx`'s remaining
  save/delete/record handlers. A thrown rejection (e.g. a raw network
  failure) previously showed no toast and could leave the button silently
  re-enabled with no feedback.
- Renamed this session's newer test files (`error.test.tsx`,
  `not-found.test.tsx`, `global-error.test.tsx`, `loading.test.tsx`,
  `product-form.test.tsx`, `stock-log-form.test.tsx`) to `*.dom.test.tsx`,
  matching stockkit's own established convention (and qkit's documented
  one) for full RTL+jsdom component-render tests — they'd drifted to plain
  `.test.tsx` despite being the same kind of test as the rest of the suite.
- `.prettierrc` now sets `endOfLine: "auto"`, matching qkit's and
  loopkit's config — this is the actual root cause of the recurring
  Windows `prettier --check` CRLF false-positives worked around
  throughout this project's development so far. `tsconfig.json`'s
  `exclude` now also excludes `.claude/worktrees`, matching loopkit.
- `product-form.tsx`'s and `stock-log-form.tsx`'s unit-cost fields
  (free-text, no native numeric validation) now get an inline
  `aria-invalid`/error-message treatment on an unparseable value,
  matching the pattern `profile-form.tsx` already established elsewhere
  in the app — previously these two (pre-existing, this session's work
  never touched them) surfaced every validation failure via `toast.error`
  only.
- Added `src/app/error.tsx` (nested-error boundary), `src/app/not-found.tsx`
  (custom 404), and `src/app/global-error.tsx` (root-layout crash boundary
  — own `<html>`/`<body>`, inline styles), matching qkit's and loopkit's
  three-file pattern. stockkit previously had none of the three, falling
  back to Next's raw default error/404 pages.
- Root layout metadata's `description` was still the unedited Next.js
  scaffold default ("A Next.js application") — replaced with a real
  description of what stockkit does.
- `<Toaster>` now sets `richColors`, matching qkit's and loopkit's config
  — toasts previously rendered without the red/green color-coded
  backgrounds both siblings have.
- Added `src/app/dashboard/loading.tsx` — a centered spinner shown while
  the dashboard segment (or any nested page below it) is loading, matching
  qkit's/loopkit's family-wide convention. Every dashboard page is
  `revalidate = 0` (always dynamic), so this previously had no fallback
  and the content area sat blank mid-navigation.
- `DashboardNav`'s content is now wrapped in `max-w-site mx-auto`, matching
  every dashboard page's own container — previously it had no width
  constraint at all, so on wide screens the wordmark and account menu
  stretched to opposite edges of the viewport with a large empty gap.
  Added inline `Overview`/`Products` nav links (shown at `sm`+, in the
  mobile burger panel below it), matching qkit's dashboard-nav pattern —
  previously there was no persistent way to navigate between dashboard
  pages other than a button embedded in the overview page's own content.
  `next.config.ts`'s `images.remotePatterns` now also allows
  `http://127.0.0.1:54321` (local Supabase CLI storage) alongside
  `*.supabase.co` — without it, `next/image` refused to render an
  uploaded avatar's URL when testing against local Supabase, which is the
  only way to exercise this feature at all per this project's setup notes.
  `profile-form.tsx`'s stall-name and avatar saves now call
  `router.refresh()` on success, so `DashboardNav` (rendered once by the
  persistent layout) picks up the change immediately instead of showing
  stale data until a hard reload.
- Pinned `postcss` to `>=8.5.12` via a `pnpm-workspace.yaml` override,
  patching a high-severity arbitrary-file-read advisory
  (GHSA-6g55-p6wh-862q) in the version pulled in transitively by `next`.
- `DashboardNav`'s account-menu avatar now renders the vendor's uploaded
  profile icon (`AvatarImage`, sourced from `dashboard/layout.tsx` reading
  `user.user_metadata.avatar_url`) instead of always showing initials —
  the upload flow shipped without ever wiring the result up anywhere.
  Also fixed the dropdown's vendor-name label, which rendered as tiny
  muted text instead of a bold name + "Vendor account" subtitle.
- Profile page's social-links inputs now show real brand icons
  (Instagram/Facebook/TikTok via `@icons-pack/react-simple-icons`, a
  generic globe for website) with proper labels, via a new
  `SocialLinksFields` component — previously plain unlabeled inputs with
  the field key as a placeholder.
- `FeedbackForm`'s NPS/category pickers and `SupportForm`'s category picker
  now use shadcn `ToggleGroup`/`Textarea` instead of hand-rolled radio
  markup and a plain `<textarea>`, matching qkit's equivalent components.
  No behavior, copy, or schema change.
- `/dashboard/profile` now covers the full profile-settings standard
  (`docs/business/2026-07-21-profile-settings-page-standard.md`): display
  name, profile icon (upload to a new `vendor-avatars` Storage bucket), and
  change-password sections, alongside the existing stall name/social links.
  Previously only stall name and social links existed on this page.
- Bumped `next` from `^16.2.9` to `^16.2.11`, patching four high-severity
  advisories (SSRF in Server Actions on custom servers, SSRF via
  attacker-controlled rewrite destination hostname) flagged by the CI
  dependency-audit gate.
- `SiteFooter` now renders the full mandatory footer per
  `docs/business/2026-07-21-landing-page-standard.md` §1.5: a `StockKit`
  wordmark (linking `/#top`) and a one-line tagline, alongside the existing
  `© <year> stockkit · a Merqo kit` credit line — it previously carried only
  the credit line, matching qkit's and loopkit's footer structure.
- Logo mark (`BrandText`, public `Navbar`, `DashboardNav`) now renders
  "StockKit" (PascalCase) instead of "stockkit" (fully lowercase), matching
  the locked cross-kit brand-naming convention. Public `Navbar` gained the
  required `#faq` link and its wordmark now uses a plain `<a href="/#top">`
  instead of `next/link`'s `Link`, matching the locked landing-page
  standard. Favicon's brand color updated to match the current (richer)
  primary — it was still the pre-refresh washed-out hex.
- Landing page visual refresh: a new `Space Grotesk` display typeface on
  every section heading, an ambient cobalt-tinted background, a `LedgerCardPreview`
  hero illustration (mock product card — on-hand count, unit cost, a recent
  stock movement), icons and `01/02/03` numbering on `HowItWorks`, icons on
  `Benefits`, a restrained `fade-rise` entrance animation, and a navbar
  restyle (floating pill → full-width sticky translucent bar).

- Landing page decomposed into section components (`Hero`, `HowItWorks`,
  `Benefits`, `Faq`, `Cta`) matching the sibling kits' structure, adding a
  "why vendors pick stockkit" Benefits section stockkit didn't have before.
- Login gained Google OAuth sign-in and a full forgot-password/reset-password
  flow, via a new `/auth/callback` route — none of this existed previously.
- Login and reset-password restyled with a new `ElevatedCard` component.
- Primary color raised from a washed-out `oklch(0.45 0.09 250)` to a
  contrast-verified richer `oklch(0.46 0.16 255)` (light) /
  `oklch(0.68 0.13 252)` (dark); fixed a dead gradient utility that had three
  identical color stops.
- Public `Navbar`/`SiteFooter` made session-aware server components.

### Removed

- The kit-local `ThemeToggleButton` widget and its public-landing-nav
  placement (next to the Dashboard/Sign-in buttons) — a signed-in
  preference control didn't belong on a public marketing page. Theme
  switching (light/dark/system) now lives in `@merqo/ui`'s shared
  `AccountMenu`, bumped to v0.18.0. `next-themes` and the `ThemeProvider`
  wiring in `src/app/layout.tsx` are unchanged — still what makes the
  `.dark` palette work.

### Note

- The unit-cost fields in `products/product-form.tsx` and
  `stock-log-form.tsx` deliberately keep their hand-rolled inputs rather
  than adopting `@merqo/ui`'s `MoneyInput`. They hold a free-text string and
  show an inline "Enter a valid unit cost" error, which is covered by tests;
  `MoneyInput` is cents-based and commits on blur with no error affordance.
  Swapping would remove tested behaviour, not duplicate code.
