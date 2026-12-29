import Link from 'next/link';

import { RecentMovements } from '@/app/admin/recent-movements';
import { requireAdmin } from '@/lib/admin';
import {
  platformTotals,
  recentActivity,
  vendorOverview,
  type PlatformTotals,
  type VendorOverview,
} from '@/lib/admin-data';
import { PAGE_ROUTES } from '@/lib/constants/routes';
import { loadFailed } from '@/lib/load-failed';
import {
  ADMIN_VENDOR_FILTER_STATUSES,
  ADMIN_VENDOR_STATUSES,
  AdminOverview,
  adminVendorListHref,
  type AdminOverviewAttentionItem,
  type AdminOverviewMetric,
  type AdminOverviewShortcutGroup,
} from '@merqo/ui';

export const revalidate = 0;

const ATTENTION_LIMIT = 5;

function attentionItems({ needsLook }: VendorOverview): AdminOverviewAttentionItem[] {
  const items: AdminOverviewAttentionItem[] = needsLook.slice(0, ATTENTION_LIMIT).map((v) => ({
    id: v.id,
    title: v.name,
    detail: v.attention.map((reason) => reason.title).join(' '),
    href: v.href,
    status: v.status,
  }));
  const more = needsLook.length - items.length;
  if (more > 0) {
    // The list is ordered most urgent first, so the rest follow on from these.
    items.push({
      id: 'more',
      title: more === 1 ? '1 more vendor needs a look' : `${more} more vendors need a look`,
      href: PAGE_ROUTES.ADMIN_VENDORS,
    });
  }
  return items;
}

function keyNumbers(totals: PlatformTotals): AdminOverviewMetric[] {
  return [
    {
      label: 'Vendors',
      value: totals.vendors,
      detail: `All time, ${totals.freeVendors} Free, ${totals.proVendors} Pro`,
      href: PAGE_ROUTES.ADMIN_VENDORS,
    },
    {
      label: 'Products',
      value: totals.products,
      detail: `All time, ${totals.activeProducts} active`,
    },
    { label: 'Stock movements', value: totals.stockMovements, detail: 'All time' },
    { label: 'Recent movements', value: totals.movements7d, detail: 'Last 7 days' },
  ];
}

function statusShortcuts({ statusCounts }: VendorOverview): AdminOverviewShortcutGroup {
  return {
    title: 'Vendors by status',
    items: ADMIN_VENDOR_FILTER_STATUSES.map((status) => ({
      label: ADMIN_VENDOR_STATUSES[status].label,
      value: statusCounts[status as keyof typeof statusCounts],
      href: adminVendorListHref(PAGE_ROUTES.ADMIN_VENDORS, {
        q: '',
        status,
        page: 1,
        filters: {},
      }),
    })),
  };
}

export default async function AdminOverviewPage() {
  await requireAdmin();

  // Loaded apart, so one failed read leaves the other parts readable.
  const [vendors, totals, activity] = await Promise.all([
    vendorOverview().catch(loadFailed),
    platformTotals().catch(loadFailed),
    recentActivity(15).catch(loadFailed),
  ]);

  return (
    <AdminOverview
      attention={vendors && attentionItems(vendors)}
      metrics={totals && keyNumbers(totals)}
      activity={{ content: <RecentMovements rows={activity} /> }}
      shortcuts={vendors ? [statusShortcuts(vendors)] : []}
      LinkComponent={Link}
    />
  );
}
