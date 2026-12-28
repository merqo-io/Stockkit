# api/qkit/sales-sync

## Purpose

`POST /api/qkit/sales-sync`, called by QKit after an order completes, so stock
and low-stock alerts do not wait for the next scheduled run.

## Contract

- `Authorization: Bearer <STOCKKIT_SYNC_SECRET>`; 401 while it is unset.
- Body `{"vendor_id": "<uuid>"}`; 400 otherwise.
- 429 past the per-IP limit. The limiter fails open, as the bearer is the gate.
- 202 at once. QKit gives up after three seconds and ignores the body, so the
  sales are applied and the alerts sent after the response. A vendor with sales
  off costs one read.

Failures are logged and left to `GET /api/cron/stock`.

## Parent

[api/qkit](../README.md)
