const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client } = require('./helpers');

// 앱의 공유 형식과 같은 머리(형식, 연, 월)를 가진 가짜 당직표
const fakeShare = (y, m) => Buffer.from(['1', y, m, '', '1.2', 1, 900, 'A', 'abc', '가|나', '33', '0101', ''].join('~')).toString('base64url');

test('팀 모드 전체 흐름: 소속 → 가입 승인 → 신청 → 확정·공개', async (t) => {
  const s = await startServer();
  t.after(s.close);
  const chief = await client(s.base).loginConsent('chief', '김치프');
  const mem = await client(s.base).loginConsent('mem', '이전공');
  const out = await client(s.base).login('out', '외부인');

  await t.test('상태 확인과 화면', async () => {
    const h = await chief.get('/api/health'); assert.equal(h.status, 200); assert.equal(h.body.ok, true);
    const page = await chief.get('/'); assert.equal(page.status, 200);
    assert.match(page.body, /<meta name="duty-team" content="1">/);
    const robots = page.body.match(/<meta name="robots"[^>]*>/g); assert.deepEqual(robots, ['<meta name="robots" content="noindex">']);
    assert.match(page.headers.get('content-security-policy'), /connect-src 'self'/);
    const a = await chief.get('/assets/favicon.svg'); assert.equal(a.status, 302); assert.match(a.headers.get('location'), /^https:\/\/onlymarch\.net\/app\/duty\/assets\/favicon\.svg$/);
    const pv = await chief.get('/privacy'); assert.equal(pv.status, 200); assert.match(pv.body, /개인정보 처리방침/);
  });

  let orgId, code, memberId, periodId;
  await t.test('동의 전에는 소속 기능을 쓸 수 없음', async () => {
    const r = await out.post('/api/orgs', { name: 'X' }); assert.equal(r.status, 403); assert.equal(r.body.code, 'consent');
    const n = await client(s.base).post('/api/orgs', { name: 'X' }); assert.equal(n.status, 401);
  });
  await t.test('소속 만들기', async () => {
    const r = await chief.post('/api/orgs', { name: '내과 전공의', displayName: '김치프' }); assert.equal(r.status, 200); orgId = r.body.id;
    const o = await chief.get(`/api/orgs/${orgId}`); assert.equal(o.body.role, 'chief'); code = o.body.inviteCode; assert.match(code, /^[A-Z2-9]{10}$/);
  });
  await t.test('다른 곳에서 보낸 변경 요청은 거절(CSRF)', async () => {
    const r = await chief.req('POST', '/api/orgs', { name: 'Y' }, { Origin: 'https://evil.example' }); assert.equal(r.status, 403);
  });
  await t.test('가입 신청과 승인', async () => {
    const pv = await mem.get(`/api/invite/${code.toLowerCase()}`); assert.equal(pv.body.name, '내과 전공의');
    const bad = await mem.post('/api/invite/AAAAAAAAAA/join', { displayName: '이전공' }); assert.equal(bad.status, 404);
    const j = await mem.post(`/api/invite/${code}/join`, { displayName: '이전공', note: 'R2' }); assert.equal(j.body.status, 'pending');
    const before = await mem.get(`/api/orgs/${orgId}`); assert.equal(before.status, 404); // 승인 전에는 못 봄
    const o = await chief.get(`/api/orgs/${orgId}`);
    const p = o.body.members.find(x => x.status === 'pending'); memberId = p.id; assert.equal(p.note, 'R2');
    const denied = await mem.post(`/api/orgs/${orgId}/members/${memberId}`, { action: 'approve' }); assert.equal(denied.status, 404);
    const ok = await chief.post(`/api/orgs/${orgId}/members/${memberId}`, { action: 'approve', personName: '이전공A' }); assert.equal(ok.status, 200);
    const me = await mem.get('/api/me'); assert.equal(me.body.orgs[0].status, 'active'); assert.equal(me.body.orgs[0].personName, '이전공A');
    const view = await mem.get(`/api/orgs/${orgId}`); assert.equal(view.body.role, 'member'); assert.equal(view.body.members, undefined); assert.equal(view.body.inviteCode, undefined);
  });
  await t.test('기간 열기와 신청', async () => {
    const no = await mem.post(`/api/orgs/${orgId}/periods`, { year: 2027, month: 1 }); assert.equal(no.status, 403);
    const p = await chief.post(`/api/orgs/${orgId}/periods`, { year: 2027, month: 1, deadline: '2099-12-31' }); periodId = p.body.id;
    const dup = await chief.post(`/api/orgs/${orgId}/periods`, { year: 2027, month: 1 }); assert.equal(dup.status, 400);
    const bad = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [32], want: [] }); assert.equal(bad.status, 400);
    const both = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [3], want: [3] }); assert.equal(both.status, 400);
    const ok = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [3, 1, 2], want: [10], note: '학회' }); assert.equal(ok.status, 200);
    const mine = await mem.get(`/api/orgs/${orgId}/periods/${periodId}/requests`); assert.deepEqual(mine.body.mine.off, [1, 2, 3]); assert.equal(mine.body.all, undefined);
    const all = await chief.get(`/api/orgs/${orgId}/periods/${periodId}/requests`);
    const row = all.body.all.find(x => x.memberId === memberId); assert.deepEqual(row.request.want, [10]); assert.equal(row.personName, '이전공A');
    const ck = await chief.post(`/api/orgs/${orgId}/periods/${periodId}/requests/${memberId}/check`); assert.equal(ck.status, 200);
  });
  await t.test('마감 뒤에는 고칠 수 없음, 다시 열면 가능', async () => {
    await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { status: 'closed' });
    const r = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [5] }); assert.equal(r.status, 400); assert.equal(r.body.code, 'closed');
    await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { deadline: '2000-01-01', status: 'open' });
    const d = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [5] }); assert.equal(d.body.code, 'deadline');
  });
  await t.test('명단 저장은 치프만', async () => {
    const data = { v: 1, s: { year: 2027, month: 1 }, p: [['이전공A', 3, 1, '', '', '1,2,3', 0, 0, '']] };
    assert.equal((await mem.put(`/api/orgs/${orgId}/profile`, { data })).status, 403);
    assert.equal((await chief.put(`/api/orgs/${orgId}/profile`, { data })).status, 200);
    assert.deepEqual((await chief.get(`/api/orgs/${orgId}/profile`)).body.data, data);
  });
  await t.test('초안은 구성원에게 안 보이고, 공개하면 보임', async () => {
    const wrong = await chief.post(`/api/orgs/${orgId}/periods/${periodId}/schedule`, { share: fakeShare(2027, 2) }); assert.equal(wrong.body.code, 'month');
    const d = await chief.post(`/api/orgs/${orgId}/periods/${periodId}/schedule`, { share: fakeShare(2027, 1) }); assert.equal(d.body.version, 1);
    assert.equal((await mem.get(`/api/orgs/${orgId}/periods/${periodId}/schedule`)).body.version, 0);
    const p = await chief.post(`/api/orgs/${orgId}/periods/${periodId}/schedule`, { share: fakeShare(2027, 1), publish: true }); assert.equal(p.body.version, 2);
    const v = await mem.get(`/api/orgs/${orgId}/periods/${periodId}/schedule`); assert.equal(v.body.version, 2); assert.equal(v.body.share, fakeShare(2027, 1));
    const o = await mem.get(`/api/orgs/${orgId}`); assert.equal(o.body.periods[0].status, 'published');
  });
  await t.test('마지막 치프 보호와 역할 변경', async () => {
    const o = await chief.get(`/api/orgs/${orgId}`), me = o.body.members.find(x => x.me);
    assert.equal((await chief.post(`/api/orgs/${orgId}/members/${me.id}`, { action: 'role', role: 'member' })).status, 400);
    assert.equal((await chief.post(`/api/orgs/${orgId}/leave`)).status, 400);
    assert.equal((await chief.del('/api/me')).body.code, 'last-chief');
    assert.equal((await chief.post(`/api/orgs/${orgId}/members/${memberId}`, { action: 'role', role: 'chief' })).status, 200);
    assert.equal((await mem.get(`/api/orgs/${orgId}/audit`)).status, 200);
  });
  await t.test('탈퇴하면 계정과 신청이 지워짐', async () => {
    const r = await chief.del('/api/me'); assert.equal(r.status, 200);
    assert.equal((await chief.get('/api/me')).body.user, null);
    assert.equal(s.db.prepare("SELECT COUNT(*) n FROM users WHERE provider_uid = 'chief'").get().n, 0);
    const o = await mem.get(`/api/orgs/${orgId}`); assert.equal(o.body.members.length, 1);
    // 혼자 남은 치프가 나가면 소속도 지워짐
    assert.equal((await mem.post(`/api/orgs/${orgId}/leave`)).status, 200);
    assert.equal(s.db.prepare('SELECT COUNT(*) n FROM orgs').get().n, 0);
    assert.equal(s.db.prepare('SELECT COUNT(*) n FROM requests').get().n, 0);
  });
});

test('카카오·구글 로그인 (가짜 응답)', async (t) => {
  const fake = async (url) => {
    const j = (o) => ({ ok: true, status: 200, json: async () => o });
    if (url.includes('kauth.kakao.com/oauth/token')) return j({ access_token: 'k' });
    if (url.includes('kapi.kakao.com')) return j({ id: 12345, kakao_account: { profile: { nickname: '카톡이' } } });
    if (url.includes('oauth2.googleapis.com/token')) return j({ access_token: 'g' });
    if (url.includes('openidconnect.googleapis.com')) return j({ sub: 'abc', name: 'Goo' });
    throw new Error('unexpected ' + url);
  };
  const s = await startServer({ kakaoRestKey: 'K', googleClientId: 'G', googleClientSecret: 'S', devLogin: false }, fake);
  t.after(s.close);
  for (const [p, name] of [['kakao', '카톡이'], ['google', 'Goo']]) {
    const c = client(s.base);
    const st = await c.get('/auth/' + p); assert.equal(st.status, 302);
    const state = new URL(st.headers.get('location')).searchParams.get('state');
    const bad = await c.get(`/auth/${p}/callback?code=x&state=wrong`); assert.match(bad.headers.get('location'), /login_error=state/);
    await c.get('/auth/' + p);
    const st2 = c.jar.dt_oauth_state;
    const cb = await c.get(`/auth/${p}/callback?code=x&state=${st2}`); assert.equal(cb.headers.get('location'), '/?team=1');
    assert.ok(state);
    const me = await c.get('/api/me'); assert.equal(me.body.user.name, name); assert.equal(me.body.user.provider, p);
    assert.equal(me.body.devLogin, false);
  }
  assert.equal((await client(s.base).get('/auth/dev-login?id=x')).status, 404);
});
