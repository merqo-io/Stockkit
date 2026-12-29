import { timingSafeEqual } from 'node:crypto';

/** Constant-time check of the bearer token; closed when `secret` is unset. */
export function secretBearerOk(request: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const provided = Buffer.from(request.headers.get('authorization') ?? '');
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

/** The check for `/api/cron/*`. */
export function cronBearerOk(request: Request): boolean {
  return secretBearerOk(request, process.env.CRON_SECRET);
}
