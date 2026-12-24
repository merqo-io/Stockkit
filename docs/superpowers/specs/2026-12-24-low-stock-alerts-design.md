# Low-stock alerts on Telegram

**Status:** Approved for build, 2026-12-24. Migration `0031`. Supersedes `2026-08-17-future-vendor-telegram-alerts-design.md`.

## Rules

- Alert once when a product gets worse: ok to low, ok to out, low to out. Nothing while it stays there. Recovery to ok re-arms it.
- Off by default behind StockKit's own switch, because vendors linked the Merqo bot for other kits. Turning it on sends one summary of what is already low or out.
- Free on every plan.
- Per-product mute. Archived products never alert.
- 22:00 to 08:00 Singapore time: hold and send in the first run after 08:00.
- 12-hour cooldown per product for the same level, so a count bouncing around the threshold does not repeat. It holds only ok to low and ok to out repeats; low to out always goes through, even after a recent "out" alert.
- Message is plain text, groups all of a vendor's pending products, says at most 20 names then "and N more", with a button to the products page. Copy says "sent", never "delivered". No promotion in these messages.

## Data

- `vendor_alert_settings(vendor_id PK, telegram_enabled bool default false, updated_at)`; owner SELECT by RLS. The only write path is `set_stock_alerts`, so the switch and the first summary cannot drift apart.
- `products.alerts_muted bool default false`, added to the authenticated column UPDATE grant.
- `stock_alerts(id, vendor_id, product_id, level low|out, status pending|sending|sent|skipped|failed, attempts int, claimed_at, sent_at, last_error text, created_at)`. Owner SELECT only. At most one `pending` row per product, by partial unique index; a worse level updates that pending row and resets its attempts and retry delay.
- Trigger on `products` AFTER UPDATE OF on_hand, low_stock_threshold, is_active, alerts_muted. SECURITY DEFINER, `search_path = ''`, not executable by clients, because vendors can only read `stock_alerts`. No alert on INSERT: a vendor adding a product with no stock already knows. It compares old and new level with the same rule as `src/lib/stock.ts`, writes the row in the same transaction. It writes nothing when alerts are off. Recovery marks a `pending` row `skipped` and leaves a `sending` row alone: that message is already on its way. A worse level arriving while a row is `sending` creates a new pending row, which is why the index covers `pending` only. Archiving or muting a product, or turning alerts off, marks its `pending` row `skipped`. Reactivating or unmuting a product does not alert by itself: the vendor has just looked at it.
- Turning alerts on goes through `set_stock_alerts(enabled)` (SECURITY DEFINER, own row only), which writes a pending row for every active, unmuted product already low or out. That is the first summary. Accepted gap: a stock change that commits while the switch is being turned on can be missed by both the summary and the trigger. Closing it would make stock changes wait on the switch, so it stays; the product alerts the next time it gets worse.
- `claim_stock_alerts(p_limit, p_vendor default null)` (the vendor filter serves the `after()` path) and `finish_stock_alert(id, status, error)` are SECURITY DEFINER, service_role only: `FOR UPDATE SKIP LOCKED`, moves pending (and `sending` older than 10 minutes) to `sending`, max 5 attempts then `failed`. A `pending` row claimed under 5 minutes ago is not claimed again unless its level got worse. A failed send for a product that has since recovered is marked `skipped`, not returned to `pending`; `finish_stock_alert` only reads the product, without locking it. Only the newest due row of a product is sent. One claim writes each row once, because a second write repeats the foreign key check on the product and can deadlock a stock change. A retryable failure returns the row to `pending`; if a newer `pending` row already exists for that product, the older one becomes `skipped` instead, because the unique index would reject it and the newer level is the true one.

## Sending

- `src/lib/alerts/` builds the message (pure function) and calls merqo `POST /api/merqo/notify-vendor` with `MERQO_CUSTOMER_SECRET`.
- Runs from `after()` following a vendor's own stock change (that vendor only), the main path, and from a Vercel cron `0 0 * * *` (08:00 Singapore) on `GET /api/cron/stock` that sends what was held overnight and retries failures, draining the queue within a time budget. The project is on Vercel Hobby, which allows one run a day at any point in that hour; a more frequent schedule needs Pro. The merqo call times out after 8 s, above the 5 s merqo gives Telegram. A network error, 429 or 5xx is tried once more within the same attempt; our own timeout is not, because the message may still arrive, so a later claim retries it. The drain budget is 35 s, so the last batch still fits in the route's 60 s. The cron is guarded by `CRON_SECRET` with a timing-safe bearer check, failing closed when unset. Vercel cron runs on production only; staging relies on `after()`.
- A held or failed alert therefore waits for the vendor's next stock change or the daily run.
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
