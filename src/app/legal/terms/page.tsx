import { BrandText } from '@/components/widgets';
import { LegalPage, legalPageMetadata, Wordmark } from '@merqo/ui';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = legalPageMetadata('terms');

export default function TermsPage() {
  return (
    <LegalPage
      doc="terms"
      kit="stockkit"
      wordmark={
        <Wordmark size="lg">
          <BrandText />
        </Wordmark>
      }
      LinkComponent={Link}
    />
  );
}
