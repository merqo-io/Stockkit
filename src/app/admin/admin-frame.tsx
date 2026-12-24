'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { BrandText } from '@/components/widgets';
import { admin } from '@/lib/admin-manifest';
import { PAGE_ROUTES } from '@/lib/constants/routes';
import { AdminShell, adminTabs } from '@merqo/ui';

export const ADMIN_TABS = adminTabs(admin);

/** Client wrapper around the shared AdminShell: the shell needs the current
 * path for its active tab, and the server layout cannot call usePathname. */
export function AdminFrame({
  hubHref,
  account,
  children,
}: {
  hubHref: string;
  account: ReactNode;
  children: ReactNode;
}) {
  return (
    <AdminShell
      wordmark={<BrandText />}
      tabs={ADMIN_TABS}
      pathname={usePathname()}
      backHref={PAGE_ROUTES.DASHBOARD}
      // Short so that all three tabs still fit a 375px phone beside it.
      backLabel="Dashboard"
      hubHref={hubHref}
      LinkComponent={Link}
      account={account}
    >
      {children}
    </AdminShell>
  );
}
