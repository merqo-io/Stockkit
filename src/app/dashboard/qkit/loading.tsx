import { ListSkeleton, PageContainer } from '@merqo/ui';
import { Skeleton } from '@merqo/ui/primitives';

export default function Loading() {
  return (
    <PageContainer>
      <div aria-hidden="true">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-1.5 h-7 w-40 sm:h-8" />
        <Skeleton className="mt-2 h-10 w-full sm:h-5 sm:w-96" />
      </div>
      <div className="mt-8 space-y-6">
        <Skeleton className="h-20 w-full sm:h-16" aria-hidden="true" />
        <ListSkeleton rows={4} label="Loading…" />
      </div>
    </PageContainer>
  );
}
