import Form from 'next/form';
import Link from 'next/link';

import { requireAdmin } from '@/lib/admin';
import { listVendors, type AdminVendorListRow } from '@/lib/admin-data';
import { loadFailed } from '@/lib/load-failed';
import {
  AdminVendorList,
  parseAdminVendorListParams,
  Timestamp,
  type AdminSearchParams,
  type DataTableColumn,
} from '@merqo/ui';
import { Badge } from '@merqo/ui/primitives';

export const revalidate = 0;

const COLUMNS: DataTableColumn<AdminVendorListRow>[] = [
  {
    header: 'Why',
    cell: (v) =>
      v.attention.length > 0 ? (
        v.attention.map((reason) => reason.title).join(' ')
      ) : (
        <span className="text-muted-foreground">Nothing to flag</span>
      ),
    className: 'min-w-52',
  },
  {
    header: 'Plan',
    cell: (v) => (v.plan === 'pro' ? <Badge>Pro</Badge> : <Badge variant="outline">Free</Badge>),
  },
  {
    header: 'Products',
    cell: (v) => <span className="font-mono">{v.productCount}</span>,
    align: 'end',
  },
  {
    header: 'Last movement',
    cell: (v) =>
      v.lastMovementAt ? (
        <Timestamp
          value={v.lastMovementAt}
          variant="date"
          className="text-muted-foreground font-mono whitespace-nowrap"
        />
      ) : (
        <span className="text-muted-foreground">None yet</span>
      ),
  },
  {
    header: 'Joined',
    cell: (v) => (
      <Timestamp
        value={v.createdAt}
        variant="date"
        className="text-muted-foreground font-mono whitespace-nowrap"
      />
    ),
  },
];

export default async function AdminVendorsPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  await requireAdmin();

  const state = parseAdminVendorListParams(await searchParams);
  const result = await listVendors(state).catch(loadFailed);

  return (
    <AdminVendorList
      state={state}
      result={result}
      columns={COLUMNS}
      description="Most urgent first. Each vendor's plan comes from merqo."
      LinkComponent={Link}
      FormComponent={Form}
    />
  );
}
