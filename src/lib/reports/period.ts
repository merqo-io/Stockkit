import { sgDayKey } from '@merqo/ui';
import { z } from 'zod';

export const PERIODS = {
  '30d': { days: 30, label: '30 days' },
  '90d': { days: 90, label: '90 days' },
  '12m': { days: 365, label: '12 months' },
} as const;

export type Period = keyof typeof PERIODS;

export const daySchema = z.iso.date();

const paramsSchema = z.object({
  period: z.enum(['30d', '90d', '12m']).catch('30d'),
  asAt: daySchema.optional().catch(undefined),
});

/** Shift a `YYYY-MM-DD` key. Plain calendar arithmetic: Singapore has no DST. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The range and stock list date for a request. Bad or future values fall back
 * rather than fail, and a plan's limit caps the period; the database enforces
 * the same limit for direct callers.
 */
export function resolveReportRequest(
  searchParams: Record<string, string | string[] | undefined>,
  maxDays: number,
  now: Date = new Date()
) {
  const parsed = paramsSchema.parse(searchParams);
  const today = sgDayKey(now);
  const period: Period = PERIODS[parsed.period].days <= maxDays ? parsed.period : '30d';
  const asAt = parsed.asAt && parsed.asAt <= today ? parsed.asAt : today;
  return { period, from: addDays(today, 1 - PERIODS[period].days), to: today, asAt };
}
