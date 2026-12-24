# src/app/(auth)/login

Combined sign-in/sign-up page. `page.tsx` is a thin `Suspense` wrapper;
`login-form.tsx` is the client component. It wraps `@merqo/ui`'s `LoginForm`
(email and password, Google, forgot password, sign-in/sign-up toggle) in
`AuthShell` (which renders the page's `<main>`, so nothing wraps it), and supplies the Supabase callbacks: `signInWithPassword`,
`signUp`, `signInWithOAuth` (forces `hl=en` on the consent screen, cross-kit
parity) and `resetPasswordForEmail`. `actions.ts` has `completeSignup`, the
server action that creates the `vendors` row after a new signup.

- During a festival run the shell takes `FestiveLoginDecoration` as
  `decoration`, a corner `FestiveMotif` as `signature` and a second motif
  beside the wordmark, outside the home link. None is given `now`, so the
  server HTML is plain and the browser clock decides after hydration.
- The shell's card column is set to `w-fit` through `className`, which keeps
  the card as wide as its form (up to the shell's `max-w-md`).
- Sign-up adds a "Business name" field through the form's `signUpFields`. The
  shared form hands callbacks only email and password, so the name lives in
  local state and is validated with `vendorSchema` inside the sign-up
  callback before `signUp` or `completeSignup` run. A failed `completeSignup`
  still toasts and redirects, because the vendor is already signed in.
- When sign-up returns no session the form shows its "Check your email" panel
  (`confirmEmail`). A sent password-reset link shows an inline notice.
- Errors are inline, not toasts. Supabase error objects go through
  `authErrorMessage` from `@merqo/ui` (`mapErrorObject`); a thrown rejection
  becomes "Something went wrong. Try again." so raw provider text never shows.
- `?error=link` (from `/auth/confirm/verify`) shows the expired-link message
  as the form's `initialError`.
- The password-requirements tooltip sits beside the Password label in sign-up
  mode only (`passwordLabelSlot`).

`completeSignup` is rate limited (5 per hour per user, 20 per hour per IP) and fails closed (the IP bucket is skipped when no client IP is known), answering with "Too many tries. Please wait and try again."

Login copy keeps real UTF-8 characters (password bullets). Rate limiting and the Supabase clients come through the `src/lib` wrappers over `@merqo/ui`.

`login-form.dom.test.tsx` relies on `test/setup.ts`'s global RTL
`cleanup()` rather than its own per-file `afterEach`, and drives the toggle,
Google, sign-in and forgot-password buttons by touch where it matters.

The business name field sets `aria-invalid` and `aria-describedby` (the shared form's `login-form-error` alert) while its validation error shows, and `completeSignup` receives the trimmed name.

The sign-in/sign-up toggle prompt reads "New to StockKit?".

`actions.test.ts` covers signup validation, the missing session, the rate
limit and the vendor write and profile-sync failures.
