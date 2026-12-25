'use client';

import type { TrendChartPoint } from '@merqo/ui';
import { DownloadButton, downloadCsv, formatMoney, SegmentedControl, TrendChart } from '@merqo/ui';
import Link from 'next/link';
import { useState } from 'react';

import { PAGE_ROUTES } from '@/lib/constants/routes';
import { PERIODS, type Period } from '@/lib/reports/period';
import { exportStockListCsv } from './actions';

// Client wrappers: a server page cannot pass the link component, formatter or
// download handler these controls take.

export function PeriodControl({
  period,
  periods,
  asAt,
  today,
}: {
  period: Period;
  periods: Period[];
  asAt: string;
  today: string;
}) {
  // Only a chosen date is carried over: today's stays implicit, so a saved link follows the calendar.
  const date = asAt === today ? '' : `&asAt=${asAt}`;
  return (
    <SegmentedControl
      ariaLabel="Report period"
      LinkComponent={Link}
      options={periods.map((key) => ({
        label: PERIODS[key].label,
        href: `${PAGE_ROUTES.REPORTS}?period=${key}${date}`,
        selected: key === period,
      }))}
    />
  );
}

export function ValueChart({ points, summary }: { points: TrendChartPoint[]; summary: string }) {
  return (
    <TrendChart
      points={points}
      variant="step"
      label="Stock value by day"
      summary={summary}
      formatValue={formatMoney}
    />
  );
}

export function StockListDownload({ day }: { day: string }) {
  const [error, setError] = useState<string | null>(null);
  async function download() {
    setError(null);
    const result = await exportStockListCsv(day);
    if (!result.success) {
      setError(result.error);
      return;
    }
    downloadCsv(`stock-list-${day}.csv`, result.csv);
  }
  return (
    <div>
      <DownloadButton
        label="Download CSV"
        pendingLabel="Preparing…"
        onDownload={download}
        onError={() => setError('Could not download the CSV. Try again.')}
      />
      {error && (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
