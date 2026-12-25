import {
  DataTable,
  ElevatedCard,
  EmptyState,
  formatDate,
  formatMoney,
  PageContainer,
  PageHeader,
  ProLock,
  StatTile,
} from '@merqo/ui';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@merqo/ui/primitives';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { PAGE_ROUTES } from '@/lib/constants/routes';
import { ENTITLEMENTS } from '@/lib/plan';
import { PERIODS, resolveReportRequest, type Period } from '@/lib/reports/period';
import { readStockList, type StockListRow } from '@/lib/reports/stock-list';
import { formatChange, summariseSeries } from '@/lib/reports/summary';
import { createServerClient } from '@/lib/supabase/server';
import { LEDGER_MD_CLASS } from '@/lib/utils';
import { readVendorTier } from '@/lib/vendor-entitlement';
import { PeriodControl, StockListDownload, ValueChart } from './report-controls';

export const metadata: Metadata = { title: 'Reports' };

// Vendor data changes on every stock movement — never statically prerender.
export const revalidate = 0;

const STOCK_LIST_COLUMNS = [
  { header: 'Product', cell: (r: StockListRow) => r.name },
  { header: 'Unit', cell: (r: StockListRow) => r.unit },
  {
    header: 'Quantity',
    align: 'end' as const,
    cell: (r: StockListRow) => <span className="font-mono">{r.quantity}</span>,
  },
  {
    header: 'Unit cost',
    align: 'end' as const,
    cell: (r: StockListRow) => <span className="font-mono">{formatMoney(r.unit_cost_cents)}</span>,
  },
  {
    header: 'Value',
    align: 'end' as const,
    cell: (r: StockListRow) => <span className="font-mono">{formatMoney(r.value_cents)}</span>,
  },
  { header: 'Estimated', cell: (r: StockListRow) => (r.estimated ? 'Yes' : 'No') },
];

function Header() {
  return (
    <PageHeader eyebrow="Inventory" title="Reports" className="mb-0">
      How the value of your stock has moved.
    </PageHeader>
  );
}

function Tiles({ report }: { report: ReturnType<typeof summariseSeries> }) {
  return (
    <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <ElevatedCard className="p-5">
        <StatTile
          label="Value now"
          value={formatMoney(report.valueNow)}
          valueClassName={LEDGER_MD_CLASS}
        />
      </ElevatedCard>
      <ElevatedCard className="p-5">
        <StatTile
          label="Change over the period"
          value={formatChange(report.change)}
          valueClassName={LEDGER_MD_CLASS}
          delta={report.changePct}
        />
      </ElevatedCard>
      <ElevatedCard className="p-5">
        <StatTile
          label="Waste cost"
          value={formatMoney(report.waste)}
          valueClassName={LEDGER_MD_CLASS}
          caption={report.wasteEstimated ? 'Partly estimated' : undefined}
        />
      </ElevatedCard>
      <ElevatedCard className="p-5">
        <StatTile
          label="Restock spend"
          value={formatMoney(report.restock)}
          valueClassName={LEDGER_MD_CLASS}
          caption={report.restockEstimated ? 'Partly estimated' : undefined}
        />
      </ElevatedCard>
    </div>
  );
}

function ValueCard({ report }: { report: ReturnType<typeof summariseSeries> }) {
  return (
    <Card className="mt-8">
      <CardContent>
        <ValueChart points={report.points} summary={report.summary} />
        <p className="text-muted-foreground mt-3 text-sm">{report.summary}</p>
        {report.estimated && (
          <p className="text-muted-foreground mt-1 text-sm">
            Dashed parts are estimates, made where no cost had been recorded yet.
          </p>
        )}
        {report.includesArchived && (
          <p className="text-muted-foreground mt-1 text-sm">
            Includes stock held in archived products, which the overview leaves out.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function StockList({
  rows,
  request,
}: {
  rows: StockListRow[] | null;
  request: ReturnType<typeof resolveReportRequest>;
}) {
  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle>Stock list as at a date</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {rows ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <form
                method="get"
                action={PAGE_ROUTES.REPORTS}
                className="flex flex-wrap items-end gap-2"
              >
                <input type="hidden" name="period" value={request.period} />
                <div className="space-y-1">
                  <Label htmlFor="asAt">Date</Label>
                  <Input
                    key={request.asAt}
                    id="asAt"
                    name="asAt"
                    type="date"
                    max={request.to}
                    defaultValue={request.asAt}
                    className="font-mono"
                  />
                </div>
                <Button type="submit" variant="outline">
                  Show
                </Button>
              </form>
              <StockListDownload day={request.asAt} />
            </div>
            <DataTable
              caption={`Stock at the end of ${formatDate(request.asAt)}`}
              rows={rows}
              columns={STOCK_LIST_COLUMNS}
              getRowKey={(r) => r.id}
              emptyState={
                <p className="text-muted-foreground text-sm">No products on that date.</p>
              }
            />
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-muted-foreground text-sm">
              See each product&apos;s quantity and value on any past date, and download it as CSV.
            </p>
            <ProLock
              label="Stock list and CSV with Pro"
              href={PAGE_ROUTES.PLAN}
              LinkComponent={Link}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ReportsPage({ searchParams }: Props) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const started = await supabase.from('stock_movements').select('id').limit(1);
  if (started.error) throw new Error('Could not load the report');
  if (!started.data?.length) {
    return (
      <PageContainer>
        <Header />
        <EmptyState
          className="mt-8"
          title="No stock movements yet"
          description="Add a product with its stock, or log a restock, and the report starts from there."
          primaryAction={
            <Button asChild>
              <Link href={PAGE_ROUTES.PRODUCTS}>Go to products</Link>
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const tier = (await readVendorTier(supabase, user.id)) ?? 'free';
  const entitlement = ENTITLEMENTS[tier];
  const isPro = tier === 'pro';
  const request = resolveReportRequest(await searchParams, entitlement.reportDays);

  const [series, stockList] = await Promise.all([
    supabase.rpc('stock_value_series', { p_from: request.from, p_to: request.to }),
    isPro ? readStockList(supabase, request.asAt) : null,
  ]);
  if (series.error || !series.data?.length || stockList?.error) {
    throw new Error('Could not load the report');
  }
  const report = summariseSeries(series.data);
  const periods = (Object.keys(PERIODS) as Period[]).filter(
    (key) => PERIODS[key].days <= entitlement.reportDays
  );

  return (
    <PageContainer>
      <Header />

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <PeriodControl
          period={request.period}
          periods={periods}
          asAt={request.asAt}
          today={request.to}
        />
        {!isPro && (
          <ProLock
            label="90 days and 12 months with Pro"
            href={PAGE_ROUTES.PLAN}
            LinkComponent={Link}
          />
        )}
      </div>

      <Tiles report={report} />

      <ValueCard report={report} />

      <StockList rows={stockList?.data ?? null} request={request} />

      <p className="text-muted-foreground mt-6 text-sm">
        An estimate from your own counts and costs. Count your stock before using it for tax or
        accounts.
      </p>
    </PageContainer>
  );
}
