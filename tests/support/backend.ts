// An in-memory stand-in for the Compass Supabase project, so browser tests never touch live data.
// It answers the same web requests the page makes (sign-in service and table reads/writes) and
// records every write so tests can check exactly what the page tried to save.
import type { Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const SUPABASE = 'https://xiqxokmuvvauilsrclbt.supabase.co';
export const SITE = 'https://streamline.test';
const ROOT = path.resolve(__dirname, '../..');
const SUPABASE_JS = path.join(ROOT, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js');

type Row = Record<string, any>;
export type Write = { method: string; table: string; query: Record<string, string>; body: any };
export type Tables = Record<string, Row[]>;

const KEYS: Record<string, string> = {
  streamline_interactions: 'id', streamline_reply_drafts: 'interaction_id', streamline_team_members: 'user_id',
  streamline_connected_accounts: 'platform', streamline_app_settings: 'id', streamline_activity_log: 'id', streamline_digests: 'id',
};

export class FakeSupabase {
  writes: Write[] = [];
  otpRequests: any[] = [];
  otpError: { status: number; msg: string } | null = null;
  googleEnabled = false;
  failReads = false;
  failWrites = false;
  serveLibrary = true;
  private seq = 1000;

  constructor(public tables: Tables) {}

  async install(page: Page) {
    await page.route(`${SITE}/**`, (r) => this.site(r));
    await page.route('https://cdn.jsdelivr.net/**', (r) =>
      this.serveLibrary ? r.fulfill({ path: SUPABASE_JS, contentType: 'application/javascript' }) : r.abort());
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ body: '', contentType: 'text/css' }));
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
    await page.route(`${SUPABASE}/**`, (r) => this.api(r));
  }

  private site(route: Route) {
    const u = new URL(route.request().url());
    const file = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    try {
      const body = readFileSync(path.join(ROOT, file));
      const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.js') ? 'application/javascript' : 'application/octet-stream';
      return route.fulfill({ body, contentType: type });
    } catch { return route.fulfill({ status: 404, body: 'not found' }); }
  }

  writesTo(table: string, method?: string) {
    return this.writes.filter((w) => w.table === table && (!method || w.method === method));
  }

  private json(route: Route, status: number, body: any) {
    return route.fulfill({ status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
  }

  private async api(route: Route) {
    const req = route.request();
    const u = new URL(req.url());
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });

    if (u.pathname === '/auth/v1/settings') return this.json(route, 200, { external: { google: this.googleEnabled, email: true } });
    if (u.pathname === '/auth/v1/otp') {
      this.otpRequests.push({ body: req.postDataJSON(), redirect: u.searchParams.get('redirect_to') });
      if (this.otpError) return this.json(route, this.otpError.status, { code: this.otpError.status, msg: this.otpError.msg });
      return this.json(route, 200, {});
    }
    if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, body: '' });
    if (u.pathname.startsWith('/auth/v1/')) return this.json(route, 200, {});

    const m = u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
    if (!m) return this.json(route, 404, { message: 'unknown path ' + u.pathname });
    const table = m[1];
    const rows = (this.tables[table] ??= []);
    const query: Record<string, string> = {};
    u.searchParams.forEach((v, k) => { query[k] = v; });
    const filters = Object.entries(query).filter(([k]) => !['select', 'order', 'on_conflict', 'limit', 'columns'].includes(k));
    const match = (r: Row) => filters.every(([k, v]) => v.startsWith('eq.') ? String(r[k]) === v.slice(3) : true);
    const wantsObject = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const prefer = req.headers()['prefer'] || '';

    if (method === 'GET') {
      if (this.failReads) return this.json(route, 500, { message: 'read failed' });
      let out = rows.filter(match);
      if (query.order) {
        const [col, dir] = query.order.split('.');
        out = [...out].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'desc' ? -1 : 1));
      }
      return this.json(route, 200, out);
    }

    const body = req.postDataJSON();
    this.writes.push({ method, table, query, body });
    if (this.failWrites) return this.json(route, 500, { message: 'write failed' });

    let affected: Row[] = [];
    if (method === 'PATCH') {
      affected = rows.filter(match);
      affected.forEach((r) => Object.assign(r, body));
    } else if (method === 'POST') {
      const key = KEYS[table];
      for (const rec of Array.isArray(body) ? body : [body]) {
        const existing = prefer.includes('merge-duplicates') ? rows.find((r) => r[key] === rec[key]) : undefined;
        if (existing) { Object.assign(existing, rec); affected.push(existing); }
        else { const row = { [key]: rec[key] ?? this.seq++, at: new Date().toISOString(), ...rec }; rows.push(row); affected.push(row); }
      }
    } else if (method === 'DELETE') {
      affected = rows.filter(match);
      this.tables[table] = rows.filter((r) => !match(r));
    }
    if (!prefer.includes('return=representation')) return route.fulfill({ status: 204, body: '' });
    return this.json(route, 200, wantsObject ? affected[0] ?? null : affected);
  }
}

// A saved sign-in, written to the browser's storage before the page loads.
export function sessionFor(user: { id: string; email: string }, nowMs: number) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(nowMs / 1000) + 24 * 3600;
  const access_token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', exp })}.sig`;
  return {
    access_token, token_type: 'bearer', expires_in: 24 * 3600, expires_at: exp, refresh_token: 'test-refresh',
    user: { id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} },
  };
}
export const STORAGE_KEY = 'sb-xiqxokmuvvauilsrclbt-auth-token';
