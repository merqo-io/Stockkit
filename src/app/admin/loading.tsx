import { AdminOverviewSkeleton } from '@merqo/ui';

// The Overview outline. Vendors, the vendor page and Activity bring their own.
// The gated layout (requireAdmin) is not covered by this boundary and renders first.
export default function Loading() {
  return <AdminOverviewSkeleton />;
}
