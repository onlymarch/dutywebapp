// Express 앱 조립. server.js 와 테스트가 함께 씁니다.
const fs = require('fs');
const path = require('path');
const express = require('express');
const makeAuth = require('./auth');
const makeApi = require('./api');
const { HttpError } = require('./util');
const privacyPage = require('./privacy');

// 아주 단순한 요청 수 제한 (메모리). 서버 한 대·프로세스 하나라 이것으로 충분합니다.
function makeLimiter() {
  const hits = new Map();
  return {
    take(key, max, windowMs) {
      const t = Date.now(), e = hits.get(key);
      if (!e || e.reset < t) { hits.set(key, { n: 1, reset: t + windowMs }); if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < t) hits.delete(k); return true; }
      return ++e.n <= max;
    },
    /** 세기만(늘리지 않음): 지금 창에서 max번 이상이면 true */
    over(key, max) { const e = hits.get(key); return !!e && e.reset >= Date.now() && e.n >= max; },
  };
}

function createApp({ db, config, fetchImpl = fetch }) {
  const limiter = makeLimiter();
  const audit = (req, action, { orgId = null, userId, data } = {}) =>
    db.prepare('INSERT INTO audit_log (at, user_id, org_id, action, data) VALUES (?, ?, ?, ?, ?)')
      .run(Date.now(), userId !== undefined ? userId : (req.user ? req.user.id : null), orgId, action, data ? JSON.stringify(data) : null);
  const auth = makeAuth({ db, config, fetch: fetchImpl, audit, limiter });
  const api = makeApi({ db, config, auth, audit, limiter });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback'); // 같은 서버의 Caddy 만 믿습니다

  // 보안 헤더. 앱 화면은 단일 HTML(인라인 스크립트·new Function·Blob 워커)이라 script-src 에 그 허용이 필요합니다.
  // 대신 외부로 나가는 연결(connect-src)은 이 주소만 허용해, 화면 스크립트가 명단을 다른 곳으로 보내지 못하게 막습니다.
  const CSP = [
    "default-src 'self'", "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://gc.zgo.at", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:", "media-src 'self' https://onlymarch.net", "font-src 'self' data:", "connect-src 'self' https://dutywebapp.goatcounter.com",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.set('X-Frame-Options', 'DENY');
    res.set('Content-Security-Policy', CSP);
    // 검색에는 첫 화면만 노출합니다(v1.45: 공식 주소가 이 서버로 바뀜). API·로그인·초대 주소는 노출하지 않습니다.
    if (!['/', '/index.html', '/sitemap.xml', '/llms.txt', '/privacy'].includes(req.path)) res.set('X-Robots-Tag', 'noindex');
    if (config.cookieSecure) res.set('Strict-Transport-Security', 'max-age=15552000');
    next();
  });

  app.get('/api/health', (req, res) => {
    let ok = true;
    try { db.prepare('SELECT 1').get(); } catch { ok = false; }
    res.status(ok ? 200 : 503).json({ ok, version: config.version || null });
  });

  app.use(auth.loadUser);
  app.use(auth.checkOrigin);
  app.use(express.json({ limit: '1mb' }));
  app.use('/auth', auth.router);
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, api);
  app.use('/api', (req, res) => res.status(404).json({ error: '없는 주소입니다.' }));

  app.get('/privacy', (req, res) => res.type('html').send(privacyPage(config)));

  // 앱 화면: index.html 에 팀 모드 표시(meta)를 넣어 보냅니다. 파일이 바뀌면 다시 읽습니다.
  const indexFile = path.join(config.staticDir, 'index.html');
  let cache = { mtime: 0, html: '' };
  function indexHtml() {
    const st = fs.statSync(indexFile);
    if (st.mtimeMs !== cache.mtime) {
      const raw = fs.readFileSync(indexFile, 'utf8');
      cache = { mtime: st.mtimeMs, html: raw.replace(/<head>/i, '<head>\n<meta name="duty-team" content="1">') };
    }
    return cache.html;
  }
  app.get(['/', '/index.html'], (req, res, next) => {
    try { res.set('Cache-Control', 'no-cache'); res.type('html').send(indexHtml()); } catch (e) { next(e); }
  });
  // 초대 링크: /join/<코드> → 앱 화면 (화면이 코드를 읽어 가입 신청 창을 엽니다)
  app.get('/join/:code', (req, res) => res.redirect('/?team=1&join=' + encodeURIComponent(String(req.params.code).replace(/[^A-Za-z0-9]/g, '').slice(0, 20))));
  // 나머지 파일(영상, 그림, sitemap 등)은 공개 사이트에 있습니다.
  app.get(/^\/(assets|promo)\/[A-Za-z0-9._\/-]+$/, (req, res) => res.redirect(302, config.publicSite + req.path.slice(1)));
  // 검색 엔진용 파일은 같은 주소에서 직접 보냅니다(sitemap 은 자기 주소의 것만 인정됨).
  for (const f of ['sitemap.xml', 'llms.txt']) app.get('/' + f, (req, res, next) => res.sendFile(path.join(config.staticDir, f), { headers: { 'Cache-Control': 'no-cache' } }, e => e && next()));
  app.get('/robots.txt', (req, res) => res.type('text').send('User-agent: *\nAllow: /$\nAllow: /?lang=\nAllow: /privacy\nAllow: /sitemap.xml\nAllow: /llms.txt\nDisallow: /\nSitemap: ' + config.baseUrl.replace(/\/?$/, '/') + 'sitemap.xml\n'));
  for (const f of ['README.md', 'README.ko.md', 'LICENSE']) app.get('/' + f, (req, res) => res.redirect(302, config.publicSite + f));

  app.use((req, res) => res.status(404).type('text').send('Not found'));
  // 오류 응답: HttpError 는 그 메시지, 그 밖은 일반 문구(내부 정보를 드러내지 않음)
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') err = new HttpError(413, '보낸 내용이 너무 큽니다.');
    if (err.type === 'entity.parse.failed') err = new HttpError(400, '요청 형식이 올바르지 않습니다.');
    const status = err.status || 500;
    if (status >= 500) console.error('[error]', req.method, req.path, err.stack || err.message);
    if (status >= 500) return res.status(status).json({ error: '서버 오류가 났습니다. 잠시 뒤 다시 시도하십시오.', code: null });
    res.status(status).json({ error: err.message, code: err.code || null, msg: err.template || err.message, params: err.params || null });
  });
  return app;
}

module.exports = { createApp };
