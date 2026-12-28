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
  if (!secretBearerOk(request, process.env.STOCKKIT_SYNC_SECRET)) {
    // Only failed auth is counted: QKit calls from a few addresses, so a rush
    // of real calls must never be limited. The limiter fails open.
    const ip = clientIp(request.headers);
    const outcome = ip
      ? await checkLimits([
          {
            key: `qkit:sales-sync:ip:${digest(ip)}`,
            limit: LIMITS.merqoIpPerMinute,
            windowSeconds: 60,
          },
        ])
      : 'allowed';
    if (outcome === 'limited') {
      return NextResponse.json(
        { error: RATE_LIMIT_MESSAGE },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }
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
