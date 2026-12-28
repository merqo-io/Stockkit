# docs/superpowers/specs

Design specs produced by the `superpowers:brainstorming` skill before
implementation — one file per feature, named `YYYY-MM-DD-<topic>-design.md`.

- `2026-07-22-landing-login-color-refresh-design.md` — landing/login
  structural parity with qkit/loopkit/paykit, plus the primary color refresh.
- `2026-07-22-landing-visual-refresh-design.md` — the follow-up visual pass
  (hero illustration, typography, navbar, motion) once structural parity
  alone turned out not to be enough.
- `2026-07-23-profile-page-standard-compliance-design.md` — bringing
  `/dashboard/profile` up to the locked profile-settings-page standard:
  display name, avatar upload, and password change, none of which existed
  before.
- `2026-07-30-plan-tier-page-design.md` — bringing stockkit up to the
  Free/Pro vendor-tier pattern qkit and paykit already ship: what Free vs.
  Pro gates, the entitlements-module shape, and why the movement-history
  gate matches the existing `.limit(10)` code rather than an invented date
  window.
- `2026-08-15-stockkit-admin-pricing-and-feature-honesty-design.md` —
  moving the hardcoded `PRO_PRICE` constant onto a live-editable
  `stockkit.pricing` table via `@merqo/ui`'s new `PricingForm` (parity
  with qkit's admin pricing pattern), raising the price to $19.99/mo per
  the cross-kit pricing-rationale doc, and removing the false "Valuation
  trend reports (coming soon)" line from the Pro feature list — a feature
  that was never built and shouldn't be advertised to a vendor whose price
  just went up.
- `2026-08-17-future-vendor-telegram-alerts-design.md` — superseded by
  `2026-12-24-low-stock-alerts-design.md` —
  stockkit never shipped Phase A (no customer-driven event the way
  qkit/loopkit had); names the already-computed low-stock/out-of-stock
  threshold as the leading candidate trigger, flags the debounce question
  a level-crossing alert needs that qkit's/loopkit's single-event triggers
  don't, and notes merqo's now-shared vendor-alert bot means only a small
  `notify-vendor` call would be needed, no new connect flow.
- `2026-12-24-cost-history-design.md` — recording product cost over time and
  a cost on every stock movement, with weighted-average cost on priced restocks.
- `2026-12-24-low-stock-alerts-design.md` — Telegram low-stock alerts sent
  through merqo: the rules, the queue tables and the sender.
- `2026-12-24-stock-value-report-design.md` — the `/dashboard/reports` page:
  value over time, waste and restock cost, stock list as at a date.

- `2026-12-24-qkit-sales-deduction-design.md` — completed QKit orders lowering
  linked stock, and undone completions returning it.

The build notes in `2026-12-24-qkit-sales-deduction-design.md` cover both the database slice and the screen and sync route.
