import { BrandText } from '@/components/widgets';
import { LegalPage, legalPageMetadata, Wordmark } from '@merqo/ui';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = legalPageMetadata('privacy');

export default function PrivacyPage() {
  return (
    <LegalPage
      doc="privacy"
      wordmark={
        <Wordmark size="lg">
          <BrandText />
        </Wordmark>
      }
      LinkComponent={Link}
    />
  );
}
