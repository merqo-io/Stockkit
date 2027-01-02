import { LandingAccountNav, LandingNav, type NavUser } from '@merqo/ui';
import Link from 'next/link';

import { signOutAction } from '@/app/actions/auth';
import { submitFeedbackAction } from '@/app/actions/feedback';
import { submitLandingSupportAction } from '@/app/actions/support';
import { BrandText } from '@/components/widgets';
import { PAGE_ROUTES, WAITLIST_URL } from '@/lib/constants/routes';
import { SUPPORT_CATEGORY_LABELS } from '@/lib/schemas';
import { Button } from '@merqo/ui/primitives';

interface NavProps {
  user?: NavUser | null;
}

// Server component: the shell is @merqo/ui's LandingNav and the signed-in end is its
// LandingAccountNav client island; the dashboard uses its own DashboardNav. The
// max-[...] variants keep the 20px side margins of the signed-out row on phones.
export function Nav({ user = null }: NavProps) {
  return (
    <LandingNav
      wordmark={
        // eslint-disable-next-line @next/next/no-html-link-for-pages -- Link leaves the old hash in the URL bar on a fragment-only jump
        <a
          href="/#top"
          className="font-display focus-visible:ring-ring focus-visible:ring-offset-background rounded-sm text-3xl font-semibold tracking-tight transition-opacity outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-offset-2 max-[400px]:text-2xl max-[340px]:text-xl"
        >
          <BrandText />
        </a>
      }
      links={[
        { label: 'About', href: '/about' },
        { label: 'FAQ', href: '/faq' },
      ]}
      end={
        <>
          {user ? (
            <LandingAccountNav
              kit="stockkit"
              dashboardHref={PAGE_ROUTES.DASHBOARD}
              user={user}
              signOutAction={signOutAction}
              actions={{
                submitSupport: submitLandingSupportAction,
                submitFeedback: submitFeedbackAction,
              }}
              supportCategories={SUPPORT_CATEGORY_LABELS}
            />
          ) : (
            <>
              {/* A text link: ghost-button padding pushes the row past a 375px screen. */}
              <Link
                href={PAGE_ROUTES.LOGIN}
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring focus-visible:ring-offset-background inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm px-1 text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-offset-2 max-[340px]:px-0"
              >
                Sign in
              </Link>
              <Button asChild size="sm" className="min-h-11 font-semibold max-[360px]:px-2">
                <a href={WAITLIST_URL}>
                  {/* One span keeps the words from becoming separate flex items, which would add the button gap between them. */}
                  <span>
                    Join <span className="max-[400px]:hidden">the</span> waitlist
                  </span>
                </a>
              </Button>
            </>
          )}
        </>
      }
    />
  );
}
