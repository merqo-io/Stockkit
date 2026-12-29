import { ListSkeleton, PageContainer } from '@merqo/ui';
import { Skeleton } from '@merqo/ui/primitives';

export default function Loading() {
  return (
    <PageContainer className="space-y-6">
      <div className="space-y-2.5" aria-hidden="true">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-40" />
      </div>
      <Skeleton className="h-20 w-full" aria-hidden="true" />
      <ListSkeleton rows={4} label="Loading…" />
    </PageContainer>
  );
}
