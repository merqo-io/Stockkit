import { describe, expect, it } from 'vitest';

import { isQuietHours } from './quiet-hours';

describe('isQuietHours', () => {
  it.each([
    ['21:59', false],
    ['22:00', true],
    ['00:00', true],
    ['07:59', true],
    ['08:00', false],
    ['12:00', false],
  ])('%s in Singapore is quiet: %s', (time, quiet) => {
    expect(isQuietHours(new Date(`2026-12-24T${time}:00+08:00`))).toBe(quiet);
  });
});
