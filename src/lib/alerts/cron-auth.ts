import { timingSafeEqual } from 'node:crypto';

/** Constant-time bearer check against CRON_SECRET; closed when it is unset. */
export function cronBearerOk(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const provided = Buffer.from(request.headers.get('authorization') ?? '');
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
