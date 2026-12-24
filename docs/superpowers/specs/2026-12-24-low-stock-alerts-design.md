# Low-stock alerts on Telegram

**Status:** Approved for build, 2026-12-24. Migration `0031`. Supersedes `2026-08-17-future-vendor-telegram-alerts-design.md`.

## Rules

- Alert once when a product gets worse: ok to low, ok to out, low to out. Nothing while it stays there. Recovery to ok re-arms it.
- Off by default behind StockKit's own switch, because vendors linked the Merqo bot for other kits. Turning it on sends one summary of what is already low or out.
- Free on every plan.
- Per-product mute. Archived products never alert.
- 22:00 to 08:00 Singapore time: hold and send in the first run after 08:00.
- 12-hour cooldown per product for the same level, so a count bouncing around the threshold does not repeat. low to out always goes through.
- Message is plain text, groups all of a vendor's pending products, says at most 20 names then "and N more", with a button to the products page. Copy says "sent", never "delivered". No promotion in these messages.

## Data

- `vendor_alert_settings(vendor_id PK, telegram_enabled bool default false, updated_at)`; owner SELECT by RLS. The only write path is `set_stock_alerts`, so the switch and the first summary cannot drift apart.
- `products.alerts_muted bool default false`, added to the authenticated column UPDATE grant.
- `stock_alerts(id, vendor_id, product_id, level low|out, status pending|sending|sent|skipped|failed, attempts int, claimed_at, sent_at, last_error text, created_at)`. Owner SELECT only. At most one `pending` row per product, by partial unique index; a worse level updates that pending row.
- Trigger on `products` AFTER UPDATE OF on_hand, low_stock_threshold, is_active. SECURITY DEFINER, `search_path = ''`, not executable by clients, because vendors can only read `stock_alerts`. No alert on INSERT: a vendor adding a product with no stock already knows. It compares old and new level with the same rule as `src/lib/stock.ts`, writes the row in the same transaction. It writes nothing when alerts are off. Recovery marks a `pending` row `skipped` and leaves a `sending` row alone: that message is already on its way. A worse level arriving while a row is `sending` creates a new pending row, which is why the index covers `pending` only. Archiving or muting a product, or turning alerts off, marks its `pending` row `skipped`. Reactivating or unmuting a product does not alert by itself: the vendor has just looked at it.
- Turning alerts on goes through `set_stock_alerts(enabled)` (SECURITY DEFINER, own row only), which writes a pending row for every active, unmuted product already low or out. That is the first summary.
- `claim_stock_alerts(p_limit, p_vendor default null)` (the vendor filter serves the `after()` path) and `finish_stock_alert(id, status, error)` are SECURITY DEFINER, service_role only: `FOR UPDATE SKIP LOCKED`, moves pending (and `sending` older than 10 minutes) to `sending`, max 5 attempts then `failed`. A retryable failure returns the row to `pending`; if a newer `pending` row already exists for that product, the older one becomes `skipped` instead, because the unique index would reject it and the newer level is the true one.

## Sending

- `src/lib/alerts/` builds the message (pure function) and calls merqo `POST /api/merqo/notify-vendor` with `MERQO_CUSTOMER_SECRET`.
- Runs from `after()` following a vendor's own stock change (that vendor only) and from a Vercel cron `*/5 * * * *` on `GET /api/cron/stock`, guarded by `CRON_SECRET` with a timing-safe bearer check, failing closed when unset. Vercel cron runs on production only; staging relies on `after()`.
- `vercel.json` gains the cron, `.env.example` gains `CRON_SECRET`, and the route uses `withLogging` (checked by `scripts/check-route-logging.mjs`).
- The bot token stays in merqo. The database never makes HTTP calls: merqo removed `pg_net` because its queue is readable.
- A crash after sending can repeat a message. Accepted: a repeat is better than a miss.

## merqo change (own PR, first)

Today `notify-vendor` answers `sent: true` whatever Telegram says, takes no button, and no route tells a kit whether a vendor is linked.

New `POST /api/merqo/vendor-connect-status` with `{vendor_id}` returns `{ok:true, linked:boolean}`, guarded and shaped like `customer-connect-status`.

`notify-vendor` returns `{ ok:true, sent:boolean, reason?: "not_linked"|"lookup_failed"|"rejected" }`; `sent` reflects Telegram's answer. Optional `button {text, url}` limited to https URLs on merqo.io hosts. Existing callers keep working. `not_linked` marks the StockKit alert `skipped`, the rest retry.

## Screens (all from @merqo/ui)

Profile gains an "Alerts" section: `VendorTelegramSection` for connecting through merqo's `vendor-connect-token` (its disconnect text, hard-coded about customer order updates, becomes an optional prop in the merqo-ui PR that adds `TrendChart`), `ToggleRow` for the switch, a "Send a test message" button, and the last sent time. The product form gains a mute `ToggleRow`. Landing copy that says "It does not send alerts" is updated.

## Tests

pgTAP for transitions, re-arm, mute, cooldown, claim exclusivity, RLS. Vitest for message building, quiet hours, cron auth, each merqo reason.
