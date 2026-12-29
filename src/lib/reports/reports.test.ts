import { describe, expect, it } from 'vitest';
import { resolveReportRequest } from './period';
import { stockListCsv } from './stock-list';
import { formatChange, summariseSeries, type SeriesRow } from './summary';

describe('resolveReportRequest', () => {
  // 17:00 UTC on the 23rd is already the 24th in Singapore.
  const now = new Date('2026-12-23T17:00:00Z');

  it('counts days on the Singapore calendar', () => {
    expect(resolveReportRequest({}, 30, now)).toEqual({
      period: '30d',
      from: '2026-11-25',
      to: '2026-12-24',
      asAt: '2026-12-24',
    });
  });

  it.each(['2026-12-25', 'yesterday', ['2026-12-01', '2026-12-02']])(
    'falls back to today for the date %s',
    (asAt) => {
      expect(resolveReportRequest({ asAt }, 365, now).asAt).toBe('2026-12-24');
    }
  );
});

const row = (value: number, extra: Partial<SeriesRow> = {}): SeriesRow => ({
  day: '2026-12-24',
  value_cents: value,
  estimated: false,
  includes_archived: false,
  waste_cents: 0,
  waste_estimated: false,
  restock_cents: 0,
  restock_estimated: false,
  ...extra,
});

describe('summariseSeries', () => {
  it('describes a fall and carries the estimate flags', () => {
    const report = summariseSeries([row(2000, { estimated: true }), row(500)]);
    expect(report.change).toBe(-1500);
    expect(report.changePct).toBe(-75);
    expect(report.estimated).toBe(true);
    expect(report.summary).toContain('fell from S$20.00 to S$5.00');
    expect(formatChange(report.change)).toBe('-S$15.00');
  });

  it('has no percentage from an empty start and no sign for no change', () => {
    expect(summariseSeries([row(0), row(100)]).changePct).toBeNull();
    expect(summariseSeries([row(100)]).summary).toContain('the same as it started');
    expect(formatChange(0)).toBe('S$0.00');
  });
});

describe('stockListCsv', () => {
  it('neutralises formulas in names and units', () => {
    const csv = stockListCsv(
      ['=SUM(A1)', '  +1', '\n@x'].map((name, i) => ({
        id: String(i),
        name,
        unit: '-kg',
        quantity: 2.5,
        unit_cost_cents: 150,
        value_cents: 375,
        estimated: true,
      }))
    );
    expect(csv).toContain("\r\n'=SUM(A1),'-kg,2.5,1.50,3.75,yes");
    expect(csv).toContain("\r\n'  +1,");
    expect(csv).toContain('"\'\n@x"');
  });
});
