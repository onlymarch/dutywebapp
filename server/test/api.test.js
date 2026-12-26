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
    const robots = page.body.match(/<meta name="robots"[^>]*>/g); assert.equal(robots.length, 1); assert.match(robots[0], /content="index, follow/);   // v1.45: 첫 화면은 검색에 노출
    assert.equal(page.headers.get('x-robots-tag'), null); assert.equal((await chief.get('/api/health')).headers.get('x-robots-tag'), 'noindex');
    const sm = await chief.get('/sitemap.xml'); assert.equal(sm.status, 200); assert.match(sm.body, /<loc>https:\/\/duty\.onlymarch\.net\/<\/loc>/);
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
    const o = await chief.get(`/api/orgs/${orgId}`); assert.equal(o.body.role, 'chief'); code = o.body.inviteCode; assert.match(code, /^[A-HJ-NP-Z]{2}[0-9]{2}$/); assert.ok(o.body.inviteExpiresAt - Date.now() > 47.9 * 3600e3);
  });
  await t.test('다른 곳에서 보낸 변경 요청은 거절(CSRF)', async () => {
    const r = await chief.req('POST', '/api/orgs', { name: 'Y' }, { Origin: 'https://evil.example' }); assert.equal(r.status, 403);
  });
  await t.test('가입 신청과 승인', async () => {
    const pv = await mem.get(`/api/invite/${code.toLowerCase()}`); assert.equal(pv.body.name, '내과 전공의');
    const pv2 = await mem.get(`/api/invite/${code.slice(0, 2).toLowerCase()}-${code.slice(2)}`); assert.equal(pv2.body.name, '내과 전공의');   // 'ab-12'처럼 입력해도 됨
    const bad = await mem.post('/api/invite/II00/join', { displayName: '이전공' }); assert.equal(bad.status, 404);
    // 소속 찾기: 2자 이상, 일부만 입력해도 찾음 / 찾기로 가입할 때는 명단에 있는 이름만 (만들 때 치프 이름만 있음)
    assert.equal((await mem.get('/api/org-search?q=내')).status, 400);
    const found = await mem.get(`/api/org-search?q=${encodeURIComponent('전공')}`); assert.deepEqual(found.body, [{ id: orgId, name: '내과 전공의', status: null }]);
    assert.deepEqual((await mem.get('/api/org-search?q=%25%25')).body, []);   // % 는 글자 그대로
    const nl = await mem.post(`/api/orgs/${orgId}/join`, { displayName: '이전공A' }); assert.equal(nl.body.code, 'not-listed');
    assert.equal((await mem.post(`/api/orgs/${orgId}/people`, { names: ['x'] })).status, 404);
    const add = await chief.post(`/api/orgs/${orgId}/people`, { names: ['이전공A', '박레지', '이전공A', ' '] }); assert.equal(add.body.added, 2);
    const tk = await mem.post(`/api/orgs/${orgId}/join`, { displayName: '김치프' }); assert.equal(tk.body.code, 'taken');
    const tk2 = await mem.post(`/api/invite/${code}/join`, { displayName: '김치프' }); assert.equal(tk2.body.code, 'taken');   // 초대 코드로도 남이 쓴 이름은 불가
    const j = await mem.post(`/api/orgs/${orgId}/join`, { displayName: ' 이전 공 a ', note: 'R2' });   // 띄어쓰기·대소문자 무관 assert.equal(j.body.status, 'pending'); assert.equal(j.body.listed, true);
    const before = await mem.get(`/api/orgs/${orgId}`); assert.equal(before.status, 404); // 승인 전에는 못 봄
    const o = await chief.get(`/api/orgs/${orgId}`);
    const p = o.body.members.find(x => x.status === 'pending'); memberId = p.id; assert.equal(p.note, 'R2');
    const denied = await mem.post(`/api/orgs/${orgId}/members/${memberId}`, { action: 'approve' }); assert.equal(denied.status, 404);
    const ppl = o.body.people; assert.deepEqual(ppl.map(x => x.name), ['김치프', '이전공A', '박레지']);
    // '이름[n]'은 레벨로 인식, 이미 있는 이름이면 레벨만 고침
    assert.equal((await chief.post(`/api/orgs/${orgId}/people`, { names: ['구번[9]'] })).status, 400);   // 레벨 범위 밖
    assert.equal((await chief.post(`/api/orgs/${orgId}/people`, { names: ['가[1,0]'] })).status, 400);  // 가중치 범위 밖
    const lv = await chief.post(`/api/orgs/${orgId}/people`, { names: ['이전공A [2]', '최인턴［4，1.5，8］', '구번[R2]', '오레지[,,6]'] }); assert.deepEqual([lv.body.added, lv.body.leveled], [3, 1]);
    const o3 = await chief.get(`/api/orgs/${orgId}`), L3 = Object.fromEntries(o3.body.people.map(x => [x.name, [x.level, x.weight, x.maxDuty].join('/')]));
    assert.deepEqual(L3, { 김치프: '//', 이전공A: '2//', 박레지: '//', 최인턴: '4/1.5/8', '구번[R2]': '//', 오레지: '//6' });
    const ci = o3.body.people.find(x => x.name === '최인턴');
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${ci.id}`, { level: 5 })).status, 400);
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${ci.id}`, { name: '최인턴[1,,2]' })).status, 200);
    const ci2 = (await chief.get(`/api/orgs/${orgId}`)).body.people.find(x => x.id === ci.id); assert.deepEqual([ci2.level, ci2.weight, ci2.maxDuty], [1, 1.5, 2]);
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${ci.id}`, { weight: null, maxDuty: 40 })).status, 400);
    for (const x of o3.body.people.filter(x => ['최인턴', '구번[R2]', '오레지'].includes(x.name))) await chief.del(`/api/orgs/${orgId}/people/${x.id}`);
    assert.equal(ppl[1].memberId, memberId); assert.equal(ppl[1].status, 'pending'); assert.equal(p.personId, ppl[1].id);
    assert.equal((await chief.del(`/api/orgs/${orgId}/people/${ppl[1].id}`)).status, 400); // 가입한 이름은 못 지움
    const ok = await chief.post(`/api/orgs/${orgId}/members/${memberId}`, { action: 'approve' }); assert.equal(ok.status, 200);
    const me = await mem.get('/api/me'); assert.equal(me.body.orgs[0].status, 'active'); assert.equal(me.body.orgs[0].personName, '이전공A');
    const view = await mem.get(`/api/orgs/${orgId}`); assert.equal(view.body.role, 'member'); assert.equal(view.body.members, undefined); assert.equal(view.body.inviteCode, undefined);
  });
  await t.test('기간 열기와 신청', async () => {
    const no = await mem.post(`/api/orgs/${orgId}/periods`, { year: 2027, month: 1 }); assert.equal(no.status, 403);
    const p = await chief.post(`/api/orgs/${orgId}/periods`, { year: 2027, month: 1, deadline: '2099-12-31' }); periodId = p.body.id;
    const dup = await chief.post(`/api/orgs/${orgId}/periods`, { year: 2027, month: 1 }); assert.equal(dup.status, 400);
    const bad = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [32], want: [] }); assert.equal(bad.status, 400);
    const both = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [3], want: [3] }); assert.equal(both.status, 400);
    // 사람별 한도: 휴무 2일, 당직 1일
    const o = await chief.get(`/api/orgs/${orgId}`), pid = o.body.people.find(x => x.memberId === memberId).id;
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${pid}`, { offMax: 40 })).status, 400);
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${pid}`, { offMax: 2, wantMax: 1 })).status, 200);
    const lim = await mem.get(`/api/orgs/${orgId}/periods/${periodId}/requests`); assert.deepEqual(lim.body.limits, { off: 2, want: 1, offDow: null, wantDow: null });
    const over = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [3, 1, 2], want: [10] }); assert.equal(over.body.code, 'limit'); assert.deepEqual(over.body.params, { n: 2 });
    const over2 = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [1], want: [10, 11] }); assert.equal(over2.body.msg, '당직 희망은 최대 {n}일까지 고를 수 있습니다.');
    // 일괄 지정: 휴무 한도 제한 없음으로
    assert.equal((await chief.post(`/api/orgs/${orgId}/people/limits`, { offMax: null })).body.changed, 3);
    const ok = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [3, 1, 2], want: [10], note: '학회' }); assert.equal(ok.status, 200);
    const mine = await mem.get(`/api/orgs/${orgId}/periods/${periodId}/requests`); assert.deepEqual(mine.body.mine.off, [1, 2, 3]); assert.equal(mine.body.all, undefined);
    // 구성원도 제출 여부는 보지만 날짜는 못 봄
    assert.deepEqual(mine.body.board, [{ name: '김치프', done: false, me: false }, { name: '이전공A', done: true, me: true }]);
    assert.ok(!JSON.stringify(mine.body.board).includes('off'));
    const all = await chief.get(`/api/orgs/${orgId}/periods/${periodId}/requests`);
    const row = all.body.all.find(x => x.memberId === memberId); assert.deepEqual(row.request.want, [10]); assert.equal(row.personName, '이전공A');
    assert.equal(row.offMax, null); assert.equal(row.wantMax, 1);
    // 요일 신청과 요일 한도
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${pid}`, { offDowMax: 8 })).status, 400);
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${pid}`, { offDowMax: 1, wantDowMax: 2 })).status, 200);
    const dl = await mem.get(`/api/orgs/${orgId}/periods/${periodId}/requests`); assert.equal(dl.body.limits.offDow, 1); assert.equal(dl.body.limits.wantDow, 2);
    const dOver = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [1], offDow: [0, 6] }); assert.equal(dOver.body.code, 'limit'); assert.deepEqual(dOver.body.params, { n: 1 });
    const dBoth = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { offDow: [5], wantDow: [5] }); assert.equal(dBoth.status, 400);
    const dBad = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { offDow: [7] }); assert.equal(dBad.status, 400);
    const dOk = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [3, 1, 2], want: [10], offDow: [6], wantDow: [3, 1, 3], note: '학회' }); assert.equal(dOk.status, 200);
    const dAll = (await chief.get(`/api/orgs/${orgId}/periods/${periodId}/requests`)).body.all.find(x => x.memberId === memberId);
    assert.deepEqual([dAll.request.offDow, dAll.request.wantDow, dAll.offDowMax, dAll.wantDowMax], [[6], [1, 3], 1, 2]);
    // 날짜별 다른 사람 신청 인원: 이름 없이 숫자만, 나는 빼고, 요일 신청은 그 요일 날짜마다 (2027-01-01 = 금요일)
    const cc = (await chief.get(`/api/orgs/${orgId}/periods/${periodId}/requests`)).body.counts;
    const days = a => a.map((v, d) => v ? d : 0).filter(Boolean);
    assert.deepEqual(days(cc.off), [1, 2, 3, 9, 16, 23, 30]);
    assert.deepEqual(days(cc.want), [4, 6, 10, 11, 13, 18, 20, 25, 27]);
    const mc = (await mem.get(`/api/orgs/${orgId}/periods/${periodId}/requests`)).body.counts;
    assert.equal(mc.off.concat(mc.want).reduce((x, y) => x + y, 0), 0);
    assert.ok(!JSON.stringify(cc).includes('이전공'));
    // 레벨별 신청 시작일([개월, 일] = 대상 달 n개월 전 d일부터): 2099년 3월은 늘 미래 → 레벨 2(이전공A)는 시작 전.
    // [1, 31] → 2월에는 31일이 없으므로 2월 마지막 날(2099-02-28). 지정 안 한 레벨은 제한 없음
    assert.equal((await mem.patch(`/api/orgs/${orgId}`, { levelLead: [[3, 5], [1, 31], null, null] })).status, 403);
    for (const bad of [[[0, 3], null, null, null], [[13, 1], null, null, null], [[1, 32], null, null, null], [30, null, null, null], [[1], null, null, null]])
      assert.equal((await chief.patch(`/api/orgs/${orgId}`, { levelLead: bad })).body.code, 'lead', JSON.stringify(bad));
    assert.equal((await chief.patch(`/api/orgs/${orgId}`, { levelLead: [[3, 5], [1, 31], null, null] })).status, 200);
    assert.deepEqual((await chief.get(`/api/orgs/${orgId}`)).body.levelLead, [[3, 5], [1, 31], null, null]);
    const fut = (await chief.post(`/api/orgs/${orgId}/periods`, { year: 2099, month: 3 })).body.id;
    const fp = (await mem.get(`/api/orgs/${orgId}`)).body.periods.find(x => x.id === fut);
    assert.deepEqual([fp.opensAt, fp.editable, fp.notYet], ['2099-02-28', false, true]);
    const early = await mem.put(`/api/orgs/${orgId}/periods/${fut}/requests/me`, { off: [1] });
    assert.equal(early.body.code, 'notyet'); assert.deepEqual(early.body.params, { d: '2099-02-28' });
    assert.equal((await mem.get(`/api/orgs/${orgId}/periods/${fut}/requests`)).body.period.notYet, true);
    assert.equal((await chief.patch(`/api/orgs/${orgId}`, { levelLead: [null, null, null, null] })).status, 200);
    assert.equal((await mem.put(`/api/orgs/${orgId}/periods/${fut}/requests/me`, { off: [1] })).status, 200);
    assert.equal((await chief.del(`/api/orgs/${orgId}/periods/${fut}`)).status, 200);
    assert.deepEqual((await mem.get(`/api/orgs/${orgId}`)).body.periods.find(x => x.id === periodId).mine.wantDow, [1, 3]);
    assert.equal((await chief.post(`/api/orgs/${orgId}/people/limits`, { offDowMax: null, wantDowMax: null })).status, 200);
    // 이름 바꾸기는 연결된 구성원에도 반영, 다른 이름으로 연결 바꾸기
    const o2 = await chief.get(`/api/orgs/${orgId}`), park = o2.body.people.find(x => x.name === '박레지');
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${park.id}`, { name: '김치프' })).status, 400);
    assert.equal((await chief.post(`/api/orgs/${orgId}/members/${memberId}`, { action: 'link', personId: park.id })).status, 200);
    assert.equal((await mem.get('/api/me')).body.orgs[0].personName, '박레지');
    const freed = o2.body.people.find(x => x.name === '이전공A');
    assert.equal((await chief.del(`/api/orgs/${orgId}/people/${freed.id}`)).status, 200); // 비어진 이름은 지울 수 있음
    assert.equal((await chief.patch(`/api/orgs/${orgId}/people/${park.id}`, { name: '이전공A' })).status, 200);
    assert.equal((await mem.get('/api/me')).body.orgs[0].personName, '이전공A');
    const ck = await chief.post(`/api/orgs/${orgId}/periods/${periodId}/requests/${memberId}/check`); assert.equal(ck.status, 200);
  });
  await t.test('마감 뒤에는 고칠 수 없음, 다시 열면 가능', async () => {
    await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { status: 'closed' });
    const r = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [5] }); assert.equal(r.status, 400); assert.equal(r.body.code, 'closed');
    await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { deadline: '2000-01-01', status: 'open' });
    const d = await mem.put(`/api/orgs/${orgId}/periods/${periodId}/requests/me`, { off: [5] }); assert.equal(d.body.code, 'deadline');
    // 마감일은 2099-1-5, 2099.1.5 형식도 받아 YYYY-MM-DD로 저장. 없는 날짜·다른 형식은 400
    const f1 = await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { deadline: '2099-1-5' }); assert.equal(f1.body.deadline, '2099-01-05');
    const f2 = await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { deadline: ' 2099.12.3 ' }); assert.equal(f2.body.deadline, '2099-12-03');
    const f3 = await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { deadline: '2099-2-30' }); assert.equal(f3.status, 400);
    const f4 = await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { deadline: '1/5/2099' }); assert.equal(f4.status, 400);
    const f5 = await chief.patch(`/api/orgs/${orgId}/periods/${periodId}`, { deadline: null }); assert.equal(f5.body.deadline, null);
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
  await t.test('사전 공개: 구성원이 초안을 보고 의견·이의 없음을 남김', async () => {
    const base = `/api/orgs/${orgId}/periods/${periodId}`;
    assert.equal((await mem.post(base + '/comments', { body: '안녕' })).body.code, 'nopreview');
    assert.equal((await mem.post(base + '/schedule', { share: fakeShare(2027, 1), preview: true })).status, 403);
    const pv = await chief.post(base + '/schedule', { share: fakeShare(2027, 1), preview: true }); assert.equal(pv.body.preview, true);
    const s = (await mem.get(base + '/schedule')).body;
    assert.equal(s.version, 2); assert.equal(s.preview.version, pv.body.version); assert.equal(s.preview.share, fakeShare(2027, 1));
    assert.equal((await mem.post(base + '/comments', { body: '' })).status, 400);
    assert.equal((await mem.post(base + '/comments', { body: 'x', day: 40 })).status, 400);
    const c1 = await mem.post(base + '/comments', { body: '12일 바꿀 수 있을까요?', day: 12 }); assert.equal(c1.status, 200);
    const c2 = await mem.post(base + '/comments', { body: '개인 사정', private: true }); assert.equal(c2.status, 200);
    assert.equal((await chief.post(base + '/comments', { body: '확인했습니다' })).status, 200);
    const cm = (await chief.get(base + '/comments')).body;
    assert.equal(cm.open, true); assert.equal(cm.comments.length, 3); assert.equal(cm.comments[0].day, 12); assert.equal(cm.comments[2].chief, true);
    assert.equal((await mem.post(base + '/ack', {})).status, 200);
    const mm = (await mem.get(base + '/comments')).body;
    assert.equal(mm.acks.me, true); assert.equal(mm.acks.count, 1); assert.equal(mm.acks.names, undefined);
    assert.deepEqual((await chief.get(base + '/comments')).body.acks.names.length, 1);
    // 새 초안을 사전 공개하면 이의 없음은 다시 눌러야 함
    await chief.post(base + '/schedule', { share: fakeShare(2027, 1), preview: true });
    assert.equal((await mem.get(base + '/comments')).body.acks.me, false);
    assert.equal((await chief.del(`${base}/comments/${c2.body.id}`)).status, 200);
    const mine = (await mem.get(base + '/comments')).body.comments; assert.equal(mine.length, 2);
    assert.equal((await mem.del(`${base}/comments/${mine[1].id}`)).status, 403);   // 치프 의견은 못 지움
    // 확정하면 사전 공개는 끝나고 의견은 남음
    await chief.post(base + '/schedule', { share: fakeShare(2027, 1), publish: true });
    const after = (await mem.get(base + '/schedule')).body; assert.equal(after.preview, null); assert.equal(after.published, true);
    const ac = (await mem.get(base + '/comments')).body; assert.equal(ac.open, false); assert.equal(ac.comments.length, 2);
    assert.equal((await mem.post(base + '/comments', { body: '늦은 의견' })).body.code, 'nopreview');
    // 사전 공개 끝내기
    await chief.post(base + '/schedule', { share: fakeShare(2027, 1), preview: true });
    assert.ok((await mem.get(base + '/schedule')).body.preview);
    assert.equal((await chief.del(base + '/schedule/preview')).status, 200);
    assert.equal((await mem.get(base + '/schedule')).body.preview, null);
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

test('90일 넘게 쓰지 않은 계정 정리', async (t) => {
  const { purgeInactive } = require('../src/purge');
  const s = await startServer();
  t.after(s.close);
  const chief = await client(s.base).loginConsent('c', '치프');
  const a = await client(s.base).loginConsent('a', '가');
  const solo = await client(s.base).loginConsent('solo', '혼자');
  const orgId = (await chief.post('/api/orgs', { name: '소속', displayName: '치프' })).body.id;
  const soloOrg = (await solo.post('/api/orgs', { name: '혼자 소속', displayName: '혼자' })).body.id;
  await chief.post(`/api/orgs/${orgId}/people`, { names: ['가'] });
  const code = (await chief.get(`/api/orgs/${orgId}`)).body.inviteCode;
  assert.equal((await a.post(`/api/invite/${code}/join`, { displayName: '가' })).body.status, 'active');   // 코드 + 명단 이름 → 바로 가입
  assert.throws(() => purgeInactive(s.db, { days: 0 }));
  const day = 864e5, now = Date.now();
  // 치프와 혼자 소속 사람은 100일 전 마지막 접속, '가'는 어제 접속
  s.db.prepare("UPDATE users SET last_seen_at = ?, created_at = ? WHERE provider_uid IN ('c', 'solo')").run(now - 100 * day, now - 200 * day);
  s.db.prepare("UPDATE users SET last_seen_at = ? WHERE provider_uid = 'a'").run(now - day);
  assert.deepEqual(purgeInactive(s.db, { days: 90, now }), { users: 2, chiefs: 1, orgs: 1 });
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM orgs WHERE id = ?').get(soloOrg).n, 0);
  const o = await a.get(`/api/orgs/${orgId}`); assert.equal(o.body.role, 'chief'); // 남은 구성원이 치프를 이어받음
  assert.equal(o.body.people.find(x => x.name === '치프').memberId, null);            // 지운 사람의 명단 이름은 비워짐
  assert.equal((await chief.get('/api/me')).body.user, null);
  assert.deepEqual(purgeInactive(s.db, { days: 90, now }), { users: 0, chiefs: 0, orgs: 0 });
});

test('여러 소속: 혼자인 소속에서 나가도 다른 소속은 그대로', async (t) => {
  const s = await startServer();
  t.after(s.close);
  const boss = await client(s.base).loginConsent('boss', '치프');
  const me = await client(s.base).loginConsent('me', '나');
  const a = (await boss.post('/api/orgs', { name: 'A병원', displayName: '치프' })).body.id;
  await boss.post(`/api/orgs/${a}/people`, { names: ['나'] });
  const code = (await boss.get(`/api/orgs/${a}`)).body.inviteCode;
  assert.equal((await me.post(`/api/invite/${code}/join`, { displayName: '나' })).body.status, 'active');
  const b = (await me.post('/api/orgs', { name: 'B병원(혼자)', displayName: '나' })).body.id;   // 두 번째 소속: 나 혼자(치프)
  assert.equal((await me.get('/api/me')).body.orgs.length, 2);
  assert.equal((await me.post(`/api/orgs/${b}/leave`)).status, 200);
  const after = (await me.get('/api/me')).body.orgs;
  assert.deepEqual(after.map(o => [o.name, o.status]), [['A병원', 'active']]);   // A병원은 그대로
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM orgs WHERE id = ?').get(b).n, 0);  // 혼자였던 B병원만 지워짐
});

test('초대 코드로는 명단에 없는 이름도 신청, 승인하면 명단에 추가 · 소속 찾기 끄기', async (t) => {
  const s = await startServer();
  t.after(s.close);
  const chief = await client(s.base).loginConsent('c', '치프');
  const a = await client(s.base).loginConsent('a', '새사람');
  const orgId = (await chief.post('/api/orgs', { name: '외과 전공의', displayName: '치프' })).body.id;
  const code = (await chief.get(`/api/orgs/${orgId}`)).body.inviteCode;
  const j = await a.post(`/api/invite/${code}/join`, { displayName: '새사람' }); assert.equal(j.body.status, 'pending'); assert.equal(j.body.listed, false);
  const o = await chief.get(`/api/orgs/${orgId}`), m = o.body.members.find(x => x.status === 'pending');
  assert.equal(m.personId, null); assert.equal(o.body.people.length, 1);
  assert.equal((await chief.post(`/api/orgs/${orgId}/members/${m.id}`, { action: 'approve' })).status, 200);
  const o2 = await chief.get(`/api/orgs/${orgId}`); const p = o2.body.people.find(x => x.name === '새사람');
  assert.equal(p.memberId, m.id); assert.equal(p.status, 'active');
  // 소속 찾기에서 숨기기
  assert.equal(o2.body.searchable, true);
  assert.equal((await chief.patch(`/api/orgs/${orgId}`, { searchable: false })).status, 200);
  assert.deepEqual((await a.get(`/api/org-search?q=${encodeURIComponent('외과')}`)).body, []);
  assert.equal((await a.post(`/api/orgs/${orgId}/join`, { displayName: '치프' })).status, 404);
  assert.equal((await chief.get(`/api/orgs/${orgId}`)).body.name, '외과 전공의');
});

test('구성원 명단 순서 바꾸기', async (t) => {
  const s = await startServer();
  t.after(s.close);
  const chief = await client(s.base).loginConsent('c', '치프');
  const orgId = (await chief.post('/api/orgs', { name: '순서', displayName: '치프' })).body.id;
  await chief.post(`/api/orgs/${orgId}/people`, { names: ['가', '나', '다'] });
  const ids = (await chief.get(`/api/orgs/${orgId}`)).body.people.map(x => x.id);
  assert.equal((await chief.post(`/api/orgs/${orgId}/people/order`, { ids: ids.slice(1) })).body.code, 'stale');
  assert.equal((await chief.post(`/api/orgs/${orgId}/people/order`, { ids: [ids[3], ids[0], ids[2], ids[1]] })).status, 200);
  assert.deepEqual((await chief.get(`/api/orgs/${orgId}`)).body.people.map(x => x.name), ['다', '치프', '나', '가']);
  await chief.post(`/api/orgs/${orgId}/people`, { names: ['라'] });   // 새 이름은 맨 아래
  assert.deepEqual((await chief.get(`/api/orgs/${orgId}`)).body.people.map(x => x.name), ['다', '치프', '나', '가', '라']);
});

test('이름의 띄어쓰기: 한글은 지우고 영문은 한 칸으로', async (t) => {
  const s = await startServer();
  t.after(s.close);
  const chief = await client(s.base).loginConsent('c', '치프');
  const orgId = (await chief.post('/api/orgs', { name: '띄어쓰기', displayName: '김 치프' })).body.id;
  await chief.post(`/api/orgs/${orgId}/people`, { names: ['홍 길 동[2]', 'Alex   Kim', '이 영희'] });
  assert.deepEqual((await chief.get(`/api/orgs/${orgId}`)).body.people.map(x => x.name + (x.level || '')), ['김치프', '홍길동2', 'Alex Kim', '이영희']);
  const dup = await chief.post(`/api/orgs/${orgId}/people`, { names: ['홍길동'] }); assert.equal(dup.body.added, 0);
});

test('초대 코드: 4자 · 48시간 유효 · 틀리면 잠금 · 코드+명단 이름이면 바로 가입', async (t) => {
  const s = await startServer();
  t.after(s.close);
  const chief = await client(s.base).loginConsent('c', '치프');
  const a = await client(s.base).loginConsent('a', '가'), b = await client(s.base).loginConsent('b', '나'), x = await client(s.base).loginConsent('x', '도둑');
  const orgId = (await chief.post('/api/orgs', { name: '소속', displayName: '치프' })).body.id;
  await chief.post(`/api/orgs/${orgId}/people`, { names: ['가'] });
  let code = (await chief.get(`/api/orgs/${orgId}`)).body.inviteCode;
  // 명단 이름 → 바로 구성원 / 명단에 없는 이름 → 승인 대기 / 소속 찾기는 명단 이름이어도 승인 대기
  const ja = await a.post(`/api/invite/${code}/join`, { displayName: '가' }); assert.equal(ja.body.status, 'active'); assert.equal((await a.get(`/api/orgs/${orgId}`)).body.role, 'member');
  assert.equal((await b.post(`/api/invite/${code}/join`, { displayName: '나' })).body.status, 'pending');
  await chief.post(`/api/orgs/${orgId}/people`, { names: ['다'] });
  assert.equal((await x.post(`/api/orgs/${orgId}/join`, { displayName: '다' })).body.status, 'pending');
  // 48시간이 지나면 거절, 새 코드는 4자이고 다시 48시간
  s.db.prepare('UPDATE orgs SET invite_expires_at = ? WHERE id = ?').run(Date.now() - 1000, orgId);
  const ex = await b.get(`/api/invite/${code}`); assert.equal(ex.status, 410); assert.equal(ex.body.code, 'invite-expired');
  const rot = await chief.post(`/api/orgs/${orgId}/invite`, {}); assert.match(rot.body.inviteCode, /^[A-HJ-NP-Z]{2}[0-9]{2}$/); assert.ok(rot.body.inviteExpiresAt > Date.now() + 47.9 * 3600e3);
  code = rot.body.inviteCode;
  // 틀린 코드(기한 지난 코드 포함) 10번 → 맞는 코드도 1시간 잠금(같은 IP의 다른 계정도). 위의 기한 지난 1번 + 9번
  for (let i = 0; i < 9; i++) assert.equal((await x.get('/api/invite/II0' + i)).status, 404);
  const lk = await x.get(`/api/invite/${code}`); assert.equal(lk.status, 429); assert.equal(lk.body.code, 'invite-locked');
  assert.equal((await b.get(`/api/invite/${code}`)).status, 429);
});
