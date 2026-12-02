import { cn } from '@merqo/ui/primitives';

interface BrandTextProps {
  className?: string;
}

// PascalCase compound per the kit-brand naming convention, rendered as a split
// gradient wordmark.
export function BrandText({ className }: BrandTextProps) {
  return (
    <>
      <span className="text-brand-gradient">Stock</span>
      <span className={cn('text-foreground', className)}>Kit</span>
    </>
  );
}
