import type { StockAlertLevel } from '@/lib/types';

export type AlertItem = { name: string; level: StockAlertLevel };

const MAX_NAMES = 20;
// Keeps twenty names well inside Telegram's 4096 character limit.
const MAX_NAME_LENGTH = 100;

/** Plain-text Telegram body for one vendor's pending alerts, out of stock first. */
export function buildAlertMessage(items: readonly AlertItem[]): string {
  const heading =
    items.length === 1
      ? 'StockKit: 1 product needs restocking.'
      : `StockKit: ${items.length} products need restocking.`;
  const ordered = [...items].sort((a, b) => Number(b.level === 'out') - Number(a.level === 'out'));
  const lines = ordered.slice(0, MAX_NAMES).map((item) => {
    const name = item.name.slice(0, MAX_NAME_LENGTH);
    return `${name}: ${item.level === 'out' ? 'out of stock' : 'low'}`;
  });
  const rest = items.length - lines.length;
  if (rest > 0) lines.push(`and ${rest} more`);
  return [heading, '', ...lines].join('\n');
}
