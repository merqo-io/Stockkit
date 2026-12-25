/**
 * An in-memory stand-in for the service-role client: it applies the filters,
 * ordering, ranges and row cap a query asks for, so a data test fails when a
 * query is not scoped the way the page needs.
 */
export type FakeRow = Record<string, unknown>;

type Options = {
  tables?: Record<string, FakeRow[]>;
  /** Table names whose reads fail, or `getUserById`. */
  failing?: string[];
  /** Staff emails by auth user id. */
  emails?: Record<string, string>;
};

/** PostgREST's `max_rows`, as configured in supabase/config.toml. */
const MAX_ROWS = 1000;

/** Splits a PostgREST filter list on the commas outside brackets. */
function terms(list: string): string[] {
  const found: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(') depth++;
    else if (list[i] === ')') depth--;
    else if (list[i] === ',' && depth === 0) {
      found.push(list.slice(start, i));
      start = i + 1;
    }
    if (depth < 0) break;
  }
  if (depth !== 0) throw new Error(`fakeSupabase: unbalanced brackets in ${list}`);
  return [...found, list.slice(start)];
}

/**
 * One `.or()` term: `column.eq.value`, `column.in.(a,b)` or `and(term,term)`.
 * It throws on what PostgREST would reject, so a malformed filter fails a test.
 */
function condition(term: string): (row: FakeRow) => boolean {
  const unsupported = new Error(`fakeSupabase: unsupported filter ${term}`);
  if (term.startsWith('and(')) {
    if (!term.endsWith(')')) throw unsupported;
    const all = terms(term.slice(4, -1)).map(condition);
    return (row) => all.every((test) => test(row));
  }
  const [, column, operator, value] = /^(\w+)\.(eq|in)\.(.*)$/.exec(term) ?? [];
  if (!column) throw unsupported;
  let values = [value];
  if (operator === 'in') {
    if (!value.startsWith('(') || !value.endsWith(')')) throw unsupported;
    values = terms(value.slice(1, -1)).map((v) => v.replaceAll('"', ''));
  } else if (/[(),"]/.test(value)) {
    throw unsupported;
  }
  return (row) => row[column] !== null && values.includes(String(row[column]));
}

export function fakeSupabase({ tables = {}, failing = [], emails = {} }: Options) {
  const reads: { table: string; filters: string[]; returned: number }[] = [];

  function from(table: string) {
    const tests: ((row: FakeRow) => boolean)[] = [];
    const orders: { column: string; ascending: boolean }[] = [];
    const filters: string[] = [];
    let slice: [number, number] | null = null;
    let limit = MAX_ROWS;
    let head = false;
    let counted = false;
    let single = false;

    function where(name: string, column: string, test: (value: string) => boolean) {
      filters.push(`${name}:${column}`);
      tests.push((row) => row[column] !== null && test(String(row[column])));
      return builder;
    }

    function run() {
      if (failing.includes(table)) return { data: null, count: null, error: { message: 'boom' } };
      const matching = (tables[table] ?? []).filter((row) => tests.every((test) => test(row)));
      matching.sort((a, b) => {
        for (const { column, ascending } of orders) {
          const order = String(a[column]).localeCompare(String(b[column]));
          if (order !== 0) return ascending ? order : -order;
        }
        return 0;
      });
      const count = counted ? matching.length : null;
      if (slice && slice[0] > 0 && slice[0] >= matching.length) {
        return { data: null, count: null, error: { code: 'PGRST103', message: 'range' } };
      }
      const rows = slice ? matching.slice(slice[0], slice[1] + 1) : matching;
      const data = head ? null : rows.slice(0, Math.min(limit, MAX_ROWS));
      reads.push({ table, filters, returned: data?.length ?? 0 });
      return { data: single ? (data?.[0] ?? null) : data, count, error: null };
    }

    const builder = {
      select(_columns: string, options?: { count?: 'exact'; head?: boolean }) {
        counted = options?.count === 'exact';
        head = options?.head === true;
        return builder;
      },
      or(list: string) {
        filters.push(`or:${list}`);
        const any = terms(list).map(condition);
        tests.push((row) => any.some((test) => test(row)));
        return builder;
      },
      eq: (column: string, value: unknown) => where('eq', column, (v) => v === String(value)),
      gt: (column: string, value: string) => where('gt', column, (v) => v > value),
      gte: (column: string, value: string) =>
        where('gte', column, (v) => Date.parse(v) >= Date.parse(value)),
      lt: (column: string, value: string) =>
        where('lt', column, (v) => Date.parse(v) < Date.parse(value)),
      in: (column: string, values: string[]) => where('in', column, (v) => values.includes(v)),
      order(column: string, options?: { ascending?: boolean }) {
        orders.push({ column, ascending: options?.ascending ?? true });
        return builder;
      },
      limit(value: number) {
        limit = value;
        return builder;
      },
      range(start: number, end: number) {
        slice = [start, end];
        return builder;
      },
      maybeSingle() {
        single = true;
        return Promise.resolve(run());
      },
      then<T>(resolve: (value: ReturnType<typeof run>) => T, reject?: (reason: unknown) => T) {
        return Promise.resolve(run()).then(resolve, reject);
      },
    };
    return builder;
  }

  const auth = {
    admin: {
      getUserById: async (id: string) =>
        failing.includes('getUserById')
          ? { data: { user: null }, error: { message: 'boom' } }
          : { data: { user: emails[id] ? { id, email: emails[id] } : null }, error: null },
    },
  };

  return { from, auth, reads };
}
