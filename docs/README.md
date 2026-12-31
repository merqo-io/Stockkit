# docs

- `FILE-LAYOUT.md` — source tree map, moved out of `AGENTS.md`.
- `DATA-MODEL.md` — full schema and RLS notes, moved out of `AGENTS.md`.
- `DATA-MODEL.md` also covers the `vendor_entitlements` cache (merqo's pushed plan) that replaced `vendors.plan` and `pricing`. Migration `0028` removed the prod-only `product_components` objects.
- `FILE-LAYOUT.md` lists no kit-local copies of shared pieces; `merqoNoLocalCopies` in `eslint.config.mjs` enforces that.
- `DATA-MODEL.md` also covers cost history (`product_cost_changes`, `0030`) and the weighted-average rule.
- `DATA-MODEL.md` also covers the low-stock alert settings and queue (`0031`).
- `meta/` — standing backlog, specs and the harness adoption log.
- The project invariants, the harness notes (hooks and merge gates) and the decision records live here too.
- `audits/`, `security/`, `superpowers/` — audit findings, security notes and per-feature specs and plans.
- Living docs write kit names in PascalCase (QKit, PayKit, PrintKit, LoopKit, StockKit) and the umbrella brand as lowercase merqo; identifiers, paths and history keep their original form.
- `DATA-MODEL.md` also covers the stock value report numbers and plan limit (`0032`).

`DATA-MODEL.md` includes the QKit sales tables and reasons added by migration `0033`.

`FILE-LAYOUT.md` includes the QKit sales screen, sync route and libraries.

`DATA-MODEL.md` lists the stock write paths, RLS access by table and the service-role client uses.
