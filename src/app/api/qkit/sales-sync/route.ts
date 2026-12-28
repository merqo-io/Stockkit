import { after, NextResponse } from 'next/server';
import { z } from 'zod';

import { secretBearerOk } from '@/lib/alerts/cron-auth';
import { syncVendorSales } from '@/lib/qkit-sales/sync-vendor';
import { checkLimits, clientIp, digest, LIMITS, RATE_LIMIT_MESSAGE } from '@/lib/rate-limit';
import { withLogging } from '@/lib/utils/with-logging';

// The work after the response: the apply budget, then up to two merqo timeouts.
export const maxDuration = 30;

const bodySchema = z.object({ vendor_id: z.uuid() });

export const POST = withLogging(async (request) => {
  const ip = clientIp(request.headers);
  // Before auth, so unauthenticated floods are bounded. The limiter fails open:
  // the bearer is the gate.
  if (ip) {
    const outcome = await checkLimits([
      {
        key: `qkit:sales-sync:ip:${digest(ip)}`,
        limit: LIMITS.merqoIpPerMinute,
        windowSeconds: 60,
      },
    ]);
    if (outcome === 'limited') {
      return NextResponse.json(
        { error: RATE_LIMIT_MESSAGE },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }
  }
  if (!secretBearerOk(request, process.env.STOCKKIT_SYNC_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'vendor_id required' }, { status: 400 });
  }
  // QKit gives up after three seconds and ignores the body.
  after(() => syncVendorSales(parsed.data.vendor_id));
  return NextResponse.json({ accepted: true }, { status: 202 });
});
