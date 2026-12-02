# src/components/widgets

Small app-wide bits used by more than one feature area: `BrandText` (the
"StockKit" logo-mark spans, PascalCase per
`docs/business/2026-07-15-kit-brand-naming-convention.md`).
No kit-local theme toggle lives here anymore — light/dark/system
switching is now a shared control inside `@merqo/ui`'s `AccountMenu`
(v0.18.0+), reachable from the signed-in dashboard.

UI primitives (badge, card, dialog, input, label, select, switch, textarea) and `cn` used here come from `@merqo/ui/primitives`, not local copies.

`BrandText` renders the PascalCase StockKit wordmark; prose elsewhere uses the same casing.
