// 로그인(카카오·구글)과 세션. gschool 의 방식을 따르되 도메인은 하나(duty.onlymarch.net)뿐이라 넘겨주기(handoff)는 없습니다.
// - 비밀번호를 저장하지 않습니다. 로그인 계정 식별자(카카오 회원번호, 구글 sub)와 표시 이름만 저장합니다.
// - 세션 토큰은 해시로만 DB에 둡니다. 쿠키는 이 주소 전용(Domain 속성 없음), HttpOnly, SameSite=Lax, (운영) Secure.
const express = require('express');
const { sha256, randomToken, parseCookies, HttpError, cleanText } = require('./util');

const SESSION_COOKIE = 'dt_sid';
const STATE_COOKIE = 'dt_oauth_state';

module.exports = function makeAuth({ db, config, fetch, audit, limiter }) {
  function setCookie(res, name, value, maxAgeMs) {
    const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
    if (config.cookieSecure) parts.push('Secure');
    if (maxAgeMs !== undefined) parts.push(`Max-Age=${Math.floor(maxAgeMs / 1000)}`);
    res.append('Set-Cookie', parts.join('; '));
  }

  function createSession(res, userId) {
    const token = randomToken();
    const ttl = config.sessionDays * 864e5, now = Date.now();
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha256(token), userId, now, now + ttl);
    setCookie(res, SESSION_COOKIE, token, ttl);
  }

  function loadUser(req, res, next) {
    req.cookies = parseCookies(req.headers.cookie);
    req.user = null;
    const token = req.cookies[SESSION_COOKIE];
    if (token) {
      const h = sha256(token);
      const row = db.prepare('SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').get(h);
      if (row && row.expires_at > Date.now()) {
        req.user = row; req.sessionHash = h;
        if (!row.last_seen_at || Date.now() - row.last_seen_at > 600e3) db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(Date.now(), row.id);
      } else if (row) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(h);
    }
    next();
  }

  // CSRF: 상태를 바꾸는 요청은 Origin(또는 Referer)이 이 주소여야 합니다. SameSite=Lax 와 이중 방어.
  function checkOrigin(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const o = req.headers.origin || req.headers.referer;
    if (!o) return next();
    try {
      const u = new URL(o), host = req.headers['x-forwarded-host'] || req.headers.host;
      if (u.host === host || u.origin === new URL(config.baseUrl).origin) return next();
    } catch { /* 아래에서 거절 */ }
    res.status(403).json({ error: '허용되지 않은 요청 출처입니다.', code: 'origin' });
  }

  function requireLogin(req, res, next) {
    if (!req.user) return next(new HttpError(401, '로그인이 필요합니다.', 'login'));
    next();
  }
  function requireConsent(req, res, next) {
    requireLogin(req, res, err => {
      if (err) return next(err);
      if (!req.user.consented_at) return next(new HttpError(403, '개인정보 수집·이용에 먼저 동의해 주십시오.', 'consent'));
      next();
    });
  }

  function upsertUser(provider, uid, name) {
    const now = Date.now();
    let u = db.prepare('SELECT * FROM users WHERE provider = ? AND provider_uid = ?').get(provider, String(uid));
    if (!u) {
      const info = db.prepare('INSERT INTO users (provider, provider_uid, name, created_at) VALUES (?, ?, ?, ?)')
        .run(provider, String(uid), cleanText(name, config.limits.nameChars) || '사용자', now);
      u = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    }
    return u;
  }

  const finish = (res, user) => { createSession(res, user.id); res.redirect('/?team=1'); };
  const fail = (res, code) => res.redirect('/?team=1&login_error=' + encodeURIComponent(code));

  function start(provider, buildUrl, ready) {
    return (req, res) => {
      if (!limiter.take('login:' + req.ip, 30, 600e3)) return res.status(429).send('잠시 뒤 다시 시도하세요.');
      if (!ready()) return fail(res, 'config');
      const state = randomToken(16);
      setCookie(res, STATE_COOKIE, state, 10 * 60e3);
      res.redirect(buildUrl(state));
    };
  }
  function callback(provider, getProfile) {
    return async (req, res) => {
      const { code, state, error } = req.query;
      const saved = req.cookies[STATE_COOKIE];
      setCookie(res, STATE_COOKIE, '', 0);
      if (error) return fail(res, String(error).slice(0, 40));
      if (!code || !state || state !== saved) return fail(res, 'state');
      try {
        const p = await getProfile(String(code));
        const user = upsertUser(provider, p.uid, p.name);
        audit(req, 'login', { userId: user.id, data: { provider } });
        finish(res, user);
      } catch (e) {
        console.error(`[${provider} login]`, e.message);
        fail(res, provider);
      }
    };
  }

  const router = express.Router();
  const kakaoRedirect = () => `${config.baseUrl}/auth/kakao/callback`;
  const googleRedirect = () => `${config.baseUrl}/auth/google/callback`;

  router.get('/kakao', start('kakao', state => {
    const u = new URL('https://kauth.kakao.com/oauth/authorize');
    u.search = new URLSearchParams({ client_id: config.kakaoRestKey, redirect_uri: kakaoRedirect(), response_type: 'code', state });
    return u.toString();
  }, () => !!config.kakaoRestKey));
  router.get('/kakao/callback', callback('kakao', async code => {
    const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: config.kakaoRestKey, redirect_uri: kakaoRedirect(), code });
    if (config.kakaoClientSecret) body.set('client_secret', config.kakaoClientSecret);
    const tr = await fetch('https://kauth.kakao.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }, body });
    const tok = await tr.json();
    if (!tr.ok || !tok.access_token) throw new Error('token ' + tr.status);
    const mr = await fetch('https://kapi.kakao.com/v2/user/me', { headers: { Authorization: `Bearer ${tok.access_token}` } });
    const me = await mr.json();
    if (!mr.ok || !me.id) throw new Error('me ' + mr.status);
    const prof = (me.kakao_account && me.kakao_account.profile) || {};
    return { uid: me.id, name: prof.nickname || (me.properties && me.properties.nickname) || '카카오 사용자' };
  }));

  router.get('/google', start('google', state => {
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.search = new URLSearchParams({ client_id: config.googleClientId, redirect_uri: googleRedirect(), response_type: 'code', scope: 'openid profile', state, prompt: 'select_account' });
    return u.toString();
  }, () => !!(config.googleClientId && config.googleClientSecret)));
  router.get('/google/callback', callback('google', async code => {
    const tr = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: config.googleClientId, client_secret: config.googleClientSecret, redirect_uri: googleRedirect(), code }),
    });
    const tok = await tr.json();
    if (!tr.ok || !tok.access_token) throw new Error('token ' + tr.status);
    const mr = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } });
    const me = await mr.json();
    if (!mr.ok || !me.sub) throw new Error('userinfo ' + mr.status);
    return { uid: me.sub, name: me.name || '구글 사용자' };
  }));

  router.post('/logout', (req, res) => {
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionHash);
    setCookie(res, SESSION_COOKIE, '', 0);
    res.json({ ok: true });
  });

  // 개발 전용: /auth/dev-login?id=a&name=홍길동  (DEV_LOGIN=1, NODE_ENV≠production)
  if (config.devLogin) {
    router.get('/dev-login', (req, res) => {
      const id = cleanText(req.query.id || 'dev1', 30);
      finish(res, upsertUser('dev', id, req.query.name || `개발자 ${id}`));
    });
    console.warn('⚠️  DEV_LOGIN 켜짐: /auth/dev-login?id=xxx 로 로그인할 수 있습니다.');
  }

  const clearSessionCookie = res => setCookie(res, SESSION_COOKIE, '', 0);
  return { router, loadUser, checkOrigin, requireLogin, requireConsent, clearSessionCookie };
};
