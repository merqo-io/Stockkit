import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ProductsPanel, StockMovementsPanel } from '@/app/admin/vendors/[id]/vendor-panels';
import { requireAdmin } from '@/lib/admin';
import { loadVendor, type VendorDetail } from '@/lib/admin-data';
import { admin, LEGACY_ACTIONS } from '@/lib/admin-manifest';
import { PAGE_ROUTES } from '@/lib/constants/routes';
import { loadFailed } from '@/lib/load-failed';
import { adminActivityHref, AdminVendorPage, Timestamp, type AdminKeyFact } from '@merqo/ui';

export const revalidate = 0;

function keyFacts(vendor: VendorDetail): AdminKeyFact[] {
  return [
    { label: 'Plan', value: vendor.plan === 'pro' ? 'Pro' : 'Free' },
    { label: 'Joined', value: <Timestamp value={vendor.createdAt} variant="date" /> },
    {
      label: 'Products',
      value: `${vendor.activeProductCount} active of ${vendor.productCount}`,
    },
    { label: 'Stock movements, 30 days', value: vendor.movements30d },
    { label: 'Stock movements, all time', value: vendor.totalMovements },
    {
      label: 'Last movement',
      value: vendor.lastMovementAt ? (
        <Timestamp value={vendor.lastMovementAt} variant="datetime" />
      ) : (
        'None yet'
      ),
    },
  ];
}

export default async function AdminVendorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const vendor = await loadVendor(id).catch(loadFailed);
  if (vendor === undefined) notFound();

  return (
    <AdminVendorPage
      manifest={admin}
      legacyActions={LEGACY_ACTIONS}
      vendor={vendor && { ...vendor, facts: keyFacts(vendor) }}
      panels={
        vendor
          ? [
              {
                title: 'Products',
                content: <ProductsPanel products={vendor.products} total={vendor.productCount} />,
              },
              {
                title: 'Recent stock movements',
                content: (
                  <StockMovementsPanel movements={vendor.movements} total={vendor.totalMovements} />
                ),
              },
            ]
          : []
      }
      activityHref={adminActivityHref(PAGE_ROUTES.ADMIN_ACTIVITY, {
        action: null,
        from: null,
        to: null,
        page: 1,
        vendor: id,
      })}
      LinkComponent={Link}
    />
  );
}
