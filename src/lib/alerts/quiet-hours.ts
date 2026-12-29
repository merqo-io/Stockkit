// Singapore has no daylight saving, so a fixed offset is exact.
const SINGAPORE_UTC_OFFSET_HOURS = 8;

/** True from 22:00 up to 08:00 Singapore time, when alerts are held. */
export function isQuietHours(now: Date): boolean {
  const hour = (now.getUTCHours() + SINGAPORE_UTC_OFFSET_HOURS) % 24;
  return hour >= 22 || hour < 8;
}
