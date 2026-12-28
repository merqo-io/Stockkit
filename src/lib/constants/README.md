# src/lib/constants

`PAGE_ROUTES` in `routes.ts` provides application paths for navigation and server-action revalidation. Active callers import `routes.ts` directly.

`WAITLIST_URL` in `routes.ts` is the merqo waitlist link every signed-out landing CTA points at.

`PAGE_ROUTES.REPORTS` is the stock value report, linked from the dashboard nav and its own period links.

`PAGE_ROUTES.PROFILE` is revalidated by the profile page's alert actions.

`PAGE_ROUTES.QKIT` is the QKit sales screen, linked from the dashboard nav and revalidated by its actions.
