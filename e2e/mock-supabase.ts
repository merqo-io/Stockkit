import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';

// Stands in for GoTrue and PostgREST on the CI dummy project URL, where the
// smoke job has no database.

const USER_ID = '6df824a1-9da2-4608-ad13-2400a9114ec0';
const USER_EMAIL = 'e2e-vendor@merqo.test';
const OBJECT_ACCEPT = 'application/vnd.pgrst.object+json';

type Row = Record<string, unknown>;

export type MockFixtures = {
  /**
   * Rows PostgREST holds per table; a table not listed is empty. Inserts and
   * updates mutate these arrays, so a spec reassigns `tables` to reset state.
   */
  tables?: Record<string, Row[]>;
  /** What an RPC returns, or a function of its args and the tables; an RPC not listed returns null. */
  rpc?: Record<string, unknown | ((args: Row, tables: Record<string, Row[]>) => unknown)>;
};

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

const user = {
  id: USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: USER_EMAIL,
  app_metadata: { provider: 'email' },
  user_metadata: {},
  factors: [],
  created_at: '2026-01-01T00:00:00Z',
};

/** The Supabase auth cookie for a signed-in, MFA-cleared (`aal2`) session. */
export function signedInCookie(
  supabaseUrl: string,
  { aal = 'aal2' }: { aal?: 'aal1' | 'aal2' } = {}
): {
  name: string;
  value: string;
} {
  const expiresAt = Math.floor(Date.now() / 1000) + 24 * 3600;
  const accessToken = [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({
      sub: USER_ID,
      email: USER_EMAIL,
      role: 'authenticated',
      aal,
      amr: [{ method: 'totp', timestamp: expiresAt - 3600 }],
      session_id: '5f1f0f6e-0d6e-4d3e-9a8e-0c4f2f6d2b11',
      exp: expiresAt,
    }),
    'mock-signature',
  ].join('.');
  const session = {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: 24 * 3600,
    expires_at: expiresAt,
    refresh_token: 'mock-refresh-token',
    user,
  };
  return {
    name: `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`,
    value: `base64-${base64url(session)}`,
  };
}

type Send = (status: number, body: unknown, headers?: object) => void;

function readRows(req: IncomingMessage, rows: unknown[], send: Send, status = 200) {
  const { method } = req;
  const { accept } = req.headers;
  const range = {
    'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}`,
  };
  if (method === 'HEAD') return send(200, undefined, range);
  if (!accept?.includes(OBJECT_ACCEPT)) return send(status, rows, range);
  return rows.length === 1
    ? send(status, rows[0], range)
    : send(406, { code: 'PGRST116', message: 'no single row' });
}

const NON_FILTER_PARAMS = new Set(['select', 'order', 'limit', 'offset', 'or', 'on_conflict']);

function applyQuery(rows: Row[], params: URLSearchParams): Row[] {
  // A keyset cursor (`or`) only ever asks for the page after the fixture rows.
  if (params.has('or')) return [];
  let out = rows.filter((row) => {
    for (const [column, expr] of params) {
      if (NON_FILTER_PARAMS.has(column)) continue;
      const [, op, value] = /^(\w+)\.(.*)$/.exec(expr) ?? [];
      if (op === 'eq' && String(row[column]) !== value) return false;
      if (op === 'gt' && String(row[column]) <= value) return false;
    }
    return true;
  });
  for (const key of [...(params.get('order')?.split(',') ?? [])].reverse()) {
    const [column, direction] = key.split('.');
    const sign = direction === 'desc' ? -1 : 1;
    out = [...out].sort((a, b) => sign * String(a[column]).localeCompare(String(b[column])));
  }
  const limit = Number(params.get('limit'));
  return limit > 0 ? out.slice(0, limit) : out;
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => (raw += chunk));
    req.on('end', () => resolve(raw ? JSON.parse(raw) : null));
  });
}

async function writeRows(req: IncomingMessage, rows: Row[], url: URL, send: Send) {
  const body = await readBody(req);
  const now = new Date().toISOString();
  if (req.method === 'POST') {
    const inserted = (Array.isArray(body) ? body : [body]).map((row) => ({
      id: randomUUID(),
      created_at: now,
      updated_at: now,
      ...(row as Row),
    }));
    rows.push(...inserted);
    return readRows(req, inserted, send, 201);
  }
  const matched = applyQuery(rows, url.searchParams);
  for (const row of matched) Object.assign(row, body as Row, { updated_at: now });
  return readRows(req, matched, send);
}

async function handleRest(
  req: IncomingMessage,
  url: URL,
  fixtures: MockFixtures,
  send: Send
): Promise<void> {
  const tables = (fixtures.tables ??= {});
  const rpc = /^\/rest\/v1\/rpc\/(.+)$/.exec(url.pathname);
  if (rpc) {
    const handler = fixtures.rpc?.[rpc[1]];
    const args = ((await readBody(req)) ?? {}) as Row;
    return send(200, typeof handler === 'function' ? handler(args, tables) : (handler ?? null));
  }

  const table = /^\/rest\/v1\/([^/]+)$/.exec(url.pathname)?.[1];
  if (!table) return send(404, { message: 'not mocked' });
  const rows = (tables[table] ??= []);

  if (req.method === 'POST' || req.method === 'PATCH') {
    return writeRows(req, rows, url, send);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(204, undefined);
  return readRows(req, applyQuery(rows, url.searchParams), send);
}

export function startSupabaseMock(fixtures: MockFixtures = {}): Server {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'https://mock.invalid');
    const { pathname } = url;
    const send: Send = (status, body, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };

    if (pathname === '/auth/v1/user') {
      return req.headers.authorization
        ? send(200, user)
        : send(401, { code: 401, msg: 'no session' });
    }
    if (pathname === '/auth/v1/admin/users') {
      return send(200, { users: [user], aud: 'authenticated' });
    }
    return void handleRest(req, url, fixtures, send);
  });
}
