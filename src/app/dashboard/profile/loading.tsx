import { PageContainer, TwoColumnSections } from '@merqo/ui';
import { Skeleton } from '@merqo/ui/primitives';

// Form-width route: it owns its skeleton so the shared full-width fallback in
// ../loading.tsx does not flash a wider layout before the page arrives.
export default function Loading() {
  return (
    <PageContainer width="form" className="space-y-7" aria-hidden="true">
      <div className="space-y-2.5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-40" />
      </div>
      <TwoColumnSections
        columnOne={
          <>
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-96 w-full rounded-xl" />
          </>
        }
        columnTwo={
          <>
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-96 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </>
        }
      />
    </PageContainer>
  );
}
