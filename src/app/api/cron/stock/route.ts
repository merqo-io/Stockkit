import { NextResponse } from 'next/server';

import { cronBearerOk } from '@/lib/alerts/cron-auth';
import { sendStockAlerts } from '@/lib/alerts/send';
import { applyAllQkitSales } from '@/lib/qkit-sales/apply';
import { withLogging } from '@/lib/utils/with-logging';

// A daily run has to drain the whole queue; see DRAIN_BUDGET_MS.
export const maxDuration = 60;

export const GET = withLogging(async (request) => {
  if (!cronBearerOk(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // First, so that alerts for stock the sales used up go out in this run.
  await applyAllQkitSales();
  return NextResponse.json(await sendStockAlerts());
});
