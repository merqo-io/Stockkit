# src/lib/alerts

## Purpose

Sends the low-stock Telegram alerts that the database queues in
`stockkit.stock_alerts` (migration 0031). The bot lives in merqo; nothing here
holds a bot token.

## Contents

- `message.ts`: pure message builder. One message per vendor, out of stock
  first, at most 20 names then "and N more".
- `quiet-hours.ts`: 22:00 to 08:00 Asia/Singapore. Nothing is claimed then.
- `notify.ts`: `POST /api/merqo/notify-vendor` (`MERQO_BASE_URL`,
  `MERQO_CUSTOMER_SECRET`, 8 s timeout,
  above the 5 s merqo gives Telegram) with a button to the products page.
  `sent: true` marks the alert sent, `reason: "not_linked"` skipped, and
  anything else (other reason, non-200, network error, timeout) retryable. A
  network error, 429 or 5xx is tried once more straight away; our own timeout
  is left to a later claim, because the message may still arrive.
- `send.ts`: claim, send, finish. Without a vendor it drains the queue within a
  time budget. Claims nothing without both merqo variables. Its budget shares the
  cron route's `maxDuration` with the QKit sales applied before it, which
  `send.test.ts` checks.
- `schedule.ts`: the `after()` hook the stock actions call for their own vendor,
  and the main way alerts go out. The daily cron (the most Vercel Hobby allows;
  more often needs Pro) sends what was held overnight or failed. It never throws.
- `telegram-link.ts`: asks merqo whether a vendor's Telegram is connected
  (`linked`, `unlinked` or `unknown`; a failed call is `unknown`), mints the
  connect deep link, and removes the link with the service client. The link
  is shared by every merqo kit.
- `test-message.ts`: the vendor's own test message: `sent`, `not_linked` or
  `failed`. Quiet hours do not apply.
- `cron-auth.ts`: the constant-time bearer check, used with `CRON_SECRET` by
  `/api/cron/stock` and with `STOCKKIT_SYNC_SECRET` by `/api/qkit/sales-sync`.

## Connectivity

Called by `app/dashboard/products/actions.ts`, `app/dashboard/profile/` and
`app/api/cron/stock/`. Uses
the service-role client, so it must stay server-only.

## Parent

[lib](../README.md)
