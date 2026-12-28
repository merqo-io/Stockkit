import { Card, CardContent, CardHeader, CardTitle } from '@merqo/ui/primitives';
import type { ReactNode } from 'react';

import type { Attention } from '@/lib/qkit-sales/attention';
import { LIST_LIMIT } from '@/lib/qkit-sales/attention';

const dateFormat = new Intl.DateTimeFormat('en-SG', {
  timeZone: 'Asia/Singapore',
  dateStyle: 'medium',
  timeStyle: 'short',
});

const when = (iso: string) => dateFormat.format(new Date(iso));

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="font-medium">{title}</h3>
      {children}
      {note && <p className="text-muted-foreground text-sm">{note}</p>}
    </div>
  );
}

function Lists({ attention }: { attention: Attention }) {
  const { unlinked, problems, shortfalls, cut } = attention;
  const unlinkedNote = cut.unlinked
    ? 'Only the most recent orders with unlinked items were checked.'
    : undefined;
  if (!unlinked.length && !problems.length && !shortfalls.length && !cut.unlinked) {
    return <p className="text-muted-foreground text-sm">Nothing from the last 30 days.</p>;
  }
  return (
    <div className="space-y-6">
      {(unlinked.length > 0 || cut.unlinked) && (
        <Group title="Sold without a link, so no stock was taken" note={unlinkedNote}>
          <ul className="space-y-1 text-sm">
            {unlinked.map((row) => (
              <li key={row.key} className="break-words">
                {row.itemName}
                {row.boothName === null ? '' : ` (${row.boothName})`}:{' '}
                <span className="font-mono">{row.qty}</span> sold, last on {when(row.lastSold)}
              </li>
            ))}
          </ul>
        </Group>
      )}
      {shortfalls.length > 0 && (
        <Group
          title="Sold more than was counted"
          note={cut.shortfalls ? `Only the newest ${LIST_LIMIT} are shown.` : undefined}
        >
          <ul className="space-y-1 text-sm">
            {shortfalls.map((row) => (
              <li key={row.key} className="break-words">
                {row.productName}: <span className="font-mono">{row.qty}</span> {row.unit} more than
                you had, on {when(row.at)}. Check the count.
              </li>
            ))}
          </ul>
        </Group>
      )}
      {problems.length > 0 && (
        <Group
          title="Orders that were not counted"
          note={cut.problems ? `Only the newest ${LIST_LIMIT} are shown.` : undefined}
        >
          <ul className="space-y-1 text-sm">
            {problems.map((row) => (
              <li key={row.id}>
                {when(row.at)}: {row.message}
              </li>
            ))}
          </ul>
        </Group>
      )}
    </div>
  );
}

/** `attention` is null when it could not be read. */
export function NeedsAttention({ attention }: { attention: Attention | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Needs attention</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {attention ? (
          <Lists attention={attention} />
        ) : (
          <p role="alert" className="text-muted-foreground text-sm">
            Could not load this list. Try again later.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
