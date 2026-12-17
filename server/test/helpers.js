// 테스트 도우미: 임시 DB 로 앱을 띄우고, 쿠키를 기억하는 간단한 클라이언트를 만듭니다.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { open, migrate } = require('../src/db');
const { createApp } = require('../src/app');

async function startServer(over = {}, fetchImpl) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dutyteam-'));
  const config = { ...require('../src/config'), devLogin: true, cookieSecure: false, isProd: false,
    staticDir: path.join(__dirname, '..', '..'), databasePath: path.join(dir, 't.db'), ...over };
  const db = open(config.databasePath); migrate(db);
  const app = createApp({ db, config, fetchImpl });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  config.baseUrl = base;
  return { base, db, config, close: () => new Promise(r => server.close(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); r(); })) };
}

function client(base) {
  const jar = {};
  async function req(method, p, body, headers = {}) {
    const res = await fetch(base + p, { method, redirect: 'manual',
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), Origin: base, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i), v = kv.slice(i + 1); if (/Max-Age=0/.test(c)) delete jar[k]; else jar[k] = v; }
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: ct.includes('json') ? await res.json() : await res.text() };
  }
  const c = { jar, req, get: p => req('GET', p), post: (p, b) => req('POST', p, b ?? {}), put: (p, b) => req('PUT', p, b), patch: (p, b) => req('PATCH', p, b), del: (p, b) => req('DELETE', p, b ?? {}) };
  c.login = async (id, name) => { const r = await c.get(`/auth/dev-login?id=${id}&name=${encodeURIComponent(name || id)}`); if (r.status !== 302) throw new Error('login ' + r.status); return c; };
  c.loginConsent = async (id, name) => { await c.login(id, name); await c.post('/api/me/consent'); return c; };
  return c;
}
module.exports = { startServer, client };
