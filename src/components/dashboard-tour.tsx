'use client';

import { DashboardTour as SharedDashboardTour, useMediaQuery } from '@merqo/ui';
import { usePathname, useRouter } from 'next/navigation';

import { markTourSeen } from '@/app/dashboard/tour-actions';
import { tourSteps } from './tour-steps';

/**
 * stockkit's wiring for `@merqo/ui`'s `DashboardTour`: supplies this kit's
 * own step content, mark-seen action, and routing, while the tour mechanism
 * itself (driver.js lifecycle, floating replay button, popover styling — the
 * steel/cobalt theme is derived from this app's own CSS tokens, so no local
 * `tour.css` is needed) is fully owned by the shared component.
 */
export function DashboardTour({
  seen,
  exampleIndicator,
}: {
  seen: boolean;
  exampleIndicator: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isMobile = useMediaQuery('(max-width: 639px)');

  return (
    <SharedDashboardTour
      steps={() => tourSteps(isMobile, exampleIndicator)}
      seen={seen}
      onFirstSeen={markTourSeen}
      isHomeRoute={pathname === '/dashboard'}
      navigateHome={() => router.push('/dashboard')}
      scopeClassName="stockkit-tour"
    />
  );
}
