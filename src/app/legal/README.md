# legal

## Purpose

The public legal-document pages and the acceptance interstitial. Content lives
in `@merqo/ui` (one source, shared by merqo and every kit); StockKit only
routes to it and, on `accept/`, records the vendor's acceptance with merqo.

## Contents

- `legal-page-client.tsx` — `LegalPageClient`, a `"use client"` wrapper that
  renders `@merqo/ui`'s `LegalPage` with StockKit's `Wordmark` (linked home by
  `LegalPage`) and `next/link`. It exists because the published `LegalPage`
  bundle drops the `"use client"` boundary of the `LegalDocument` inside it,
  which breaks rendering from a Server Component. Delete it once the package
  keeps the boundary.
- `terms/page.tsx` — `TermsPage`, a Server Component rendering
  `<LegalPageClient doc="terms" kit="stockkit" />` and exporting
  `legalPageMetadata("terms")`. The `kit` prop scopes the rendered Annex to
  StockKit's own schedule only, not every sibling kit's.
- `privacy/page.tsx` — `PrivacyPage`, the same for `doc="privacy"`.
- `accept/page.tsx` — `LegalAcceptPage`. The interstitial
  `src/app/dashboard/layout.tsx`'s inline `requireCurrentLegalAcceptance` call
  (`@/lib/legal-gate`) redirects a signed-in vendor to when their accepted
  terms/privacy versions are behind `@merqo/ui`'s `LEGAL_VERSIONS`. Reads the
  `next` search param (through `safeRedirectPath`, `@merqo/ui`) and renders
  `AuthShell` around `AcceptTermsForm` (agree checkbox, submit disabled until
  ticked, posts to `acceptLegalTerms`). A "Sign out" form in the shell footer
  posts to `signOutAction`, the only exit for a vendor who declines;
  `AcceptTermsPage` is not used because it has no slot for it. Deliberately
  runs **no** legal-gate check itself — it is what the gate redirects to, so
  gating it would loop.
- `accept/page.dom.test.tsx` — covers the touch-gated submit, `next`
  sanitising and the sign-out exit.
- `accept/actions.ts` — `acceptLegalTerms` server action. Re-checks for a
  signed-in user (redirects to `/login` otherwise), reads the vendor's
  real `ip`/`user_agent` (via `headers()` and `clientIp` from
  `src/lib/rate-limit.ts`, which never trusts the first
  `x-forwarded-for` hop, falling back to `unknown`; this action
  runs on the vendor's own browser submission), then `POST`s
  `/api/merqo/legal-accept` on merqo once per doc type (`terms`,
  `privacy`) — bearer-authed with `MERQO_CUSTOMER_SECRET`, `kit_slug:
"stockkit"`, each body carrying the SHA-256 of that doc's
  `getLegalDocSource(docType, "stockkit")` (StockKit's own scoped schedule,
  not the full multi-kit annex). Each call is independent, and merqo maps a
  duplicate `(email, doc_type, doc_version)` to a success, so a conflict
  on one doc never blocks the other. On success it primes the local
  `legal_check_state` cache to `is_current = true` and redirects to a
  `safeRedirectPath`-checked `next` (default `/dashboard`).
- `accept/actions.test.ts` — covers the two independent posts (asserting
  `ip`/`user_agent` land in both bodies), the cache prime, `next`-param
  safety (absolute / protocol-relative rejected), the no-user and
  missing-secret branches, and a non-2xx throw.

## Connectivity

StockKit owns no acceptance record — merqo does (`merqo.legal_acceptances`).
The gate that sends vendors here lives in `@/lib/legal-gate`
(`requireCurrentLegalAcceptance`), called inline from
`src/app/dashboard/layout.tsx` right after its own `/login` check — StockKit
has no shared vendor-gate helper (unlike QKit, LoopKit, PayKit), so the layout
is the one real entry point. `terms/` and `privacy/` are also linked from the
site footer (`@merqo/ui`'s `LegalFooterLinks` in
`src/components/layout/site-footer.tsx`).

## Parent

[app](../README.md)
