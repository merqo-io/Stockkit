import { findPageWidthViolations } from '@merqo/ui';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const DASHBOARD_DIR = path.dirname(fileURLToPath(import.meta.url));

function collect(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collect(full);
    return entry.name === 'page.tsx' || entry.name === 'loading.tsx' ? [full] : [];
  });
}

describe('dashboard page widths', () => {
  const files = collect(DASHBOARD_DIR);

  it('finds the dashboard pages and skeletons', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((f) => [path.relative(DASHBOARD_DIR, f), f]))(
    '%s has no literal max-w-* class',
    (_name, file) => {
      expect(findPageWidthViolations(readFileSync(file, 'utf8'))).toEqual([]);
    }
  );
});
