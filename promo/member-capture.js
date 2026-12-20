// 구성원용 사용법 영상(세로) 캡처: 개발용 팀 서버를 임시 DB로 띄우고, 치프(PC)·다른 구성원이 준비한 상태에서
// 구성원(휴대폰 390×780, 2배)이 가입 → 희망일 신청 → 확정 당직표 확인까지 하는 화면을 찍습니다.
// 사용: node promo/member-capture.js   → promo/member/ko/<키>.png (780×1560) + manifest.json(버튼 위치, 2배 픽셀)
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = path.join(__dirname, 'member', 'ko');
const PORT = 3460 + Math.floor(Math.random() * 30), BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dutyteam-video-'));
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'server'), env: { ...process.env, NODE_ENV: 'development', DEV_LOGIN: '1', PORT: String(PORT), HOSTNAME_BIND: '127.0.0.1', STATIC_DIR: ROOT, DATA_DIR: dataDir, BASE_URL: BASE }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++){ try { if ((await fetch(BASE + '/api/health')).ok) break; } catch(e){} await sleep(100); }
  const b = await chromium.launch();
  const HIDE = '.tm-dev{display:none!important} #toast{display:none!important}';   // 개발용 로그인 칸·알림은 영상에서 숨김
  const ctxOpts = { locale: 'ko-KR', timezoneId: 'Asia/Seoul' };
  const answer = async (p, value, yes = true) => { await p.waitForSelector('#askDialog[open]'); if (value !== undefined) await p.fill('#askInput', value); await p.click(yes ? '#askYes' : '#askNo'); await p.waitForTimeout(300); };
  const tm = (p, act, extra = '') => p.click(`:is(#teamBody,#tmDlg[open]) [data-tm="${act}"]${extra}`);
  const settle = p => p.waitForTimeout(500);
  const manifest = {};
  try {
    // ── 치프(PC): 소속 만들기 · 명단 · 다음 달 신청 열기
    const chief = await (await b.newContext({ ...ctxOpts, viewport: { width: 1280, height: 900 } })).newPage();
    await chief.goto(`${BASE}/auth/dev-login?id=chief1&name=${encodeURIComponent('김치프')}`); await chief.waitForSelector('#tmAgree');
    await chief.check('#tmAgree'); await tm(chief, 'consent'); await chief.waitForSelector('#teamBody [data-tm="new-org"]');
    await tm(chief, 'new-org'); await answer(chief, '한빛병원 내과'); await answer(chief, '김치프');
    await chief.waitForSelector('#tmInvite', { state: 'attached' });
    const code = await chief.evaluate(() => team.org.inviteCode), orgId = await chief.evaluate(() => team.orgId);
    await tm(chief, 'add-names'); await answer(chief, '이레지[2], 박전공[3], 최전공[3], 정펠로[2], 한교수[1]'); await settle(chief);
    await tm(chief, 'new-period'); await answer(chief); await answer(chief, '');
    await chief.waitForSelector('#tmOpenReq');
    const pid = await chief.evaluate(() => team.periodId), ym = await chief.evaluate(() => team.org.periods[0]);
    // 레벨 2는 시작일 전(잠김 화면 촬영용) — 나중에 풂
    await chief.evaluate(() => api('PATCH', tmPath(), { levelLead: [null, [1, 31], null, null] }));
    // ── 다른 구성원 3명: 초대 코드로 가입(명단 이름 → 바로 가입) 후 신청 → 날짜별 인원 말풍선용
    const others = [['m2', '박전공', { off: [8, 16], want: [23] }], ['m3', '최전공', { off: [8], want: [15, 23] }], ['m4', '정펠로', { off: [9, 31], want: [] }]];
    for (const [id, name, req] of others){
      const p = await (await b.newContext(ctxOpts)).newPage();
      await p.goto(`${BASE}/auth/dev-login?id=${id}&name=${encodeURIComponent(name)}`); await p.waitForSelector('#tmAgree');
      const r = await p.evaluate(async ({ code, name, orgId, pid, req }) => {
        await api('POST', '/me/consent'); await api('POST', `/invite/${code}/join`, { displayName: name, note: '' });
        try { await api('PUT', `/orgs/${orgId}/periods/${pid}/requests/me`, req); return 'ok'; } catch(e){ return e.message; } }, { code, name, orgId, pid, req });
      if (r !== 'ok') console.log('other', name, r);   // 정펠로(레벨 2)는 잠김 → 풀린 뒤 다시 냄
      p.ctx = p.context(); others.find(o => o[0] === id).push(p);
    }
    // ── 구성원(휴대폰)
    const ctx = await b.newContext({ ...ctxOpts, viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => { try { localStorage.setItem('dfiDuty:welcomeDone', '1'); } catch (e) {} });   // 첫 방문 30초 영상 안내는 영상에 넣지 않음
    const mem = await ctx.newPage();
    const shot = async (key, targets = {}) => {
      await mem.addStyleTag({ content: HIDE });
      if (key !== 'tip') await mem.evaluate(() => { if (window.teamHideCountTip) teamHideCountTip(); });
      await mem.waitForTimeout(350);
      await mem.screenshot({ path: path.join(OUT, key + '.png') });
      const T = {};
      for (const [k, sel] of Object.entries(targets)){
        const bb = await mem.locator(sel).first().boundingBox();
        if (!bb) throw new Error(`no target ${key}.${k}: ${sel}`);
        T[k] = [bb.x * 2, bb.y * 2, bb.width * 2, bb.height * 2].map(Math.round);
      }
      manifest[key] = T; console.log('shot', key, JSON.stringify(T));
    };
    await mem.goto(`${BASE}/join/${code}`); await mem.waitForSelector('#teamBody .tm-kakao'); await mem.evaluate(() => scrollTo(0, 0));
    await shot('login', { kakao: '#teamBody .tm-kakao', google: '#teamBody .tm-google' });
    await mem.goto(`${BASE}/auth/dev-login?id=mem1&name=${encodeURIComponent('이레지')}`); await mem.waitForSelector('#tmAgree');
    await mem.goto(`${BASE}/?team=1`); await mem.waitForSelector('#tmAgree');   // 초대 링크 없이 들어온 경우: [소속 찾아 가입]으로 가입
    await mem.check('#tmAgree');
    await mem.locator('[data-tm="consent"]').scrollIntoViewIfNeeded();
    await shot('consent', { agree: '#teamBody .tm-check', btn: '#teamBody [data-tm="consent"]' });
    await tm(mem, 'consent'); await mem.waitForSelector('#teamBody [data-tm="find-org"]'); await settle(mem);
    if (await mem.locator('#askDialog[open]').count()) await answer(mem, undefined, false);
    await mem.evaluate(() => scrollTo(0, 0));
    await shot('find', { find: '#teamBody .tm-open [data-tm="find-org"]' });
    // 소속 찾기: 이름 일부(2자 이상) 입력 → 목록에서 고르기
    await tm(mem, 'find-org'); await mem.waitForSelector('#tmDlg[open] #tmOrgQ');
    await mem.type('#tmOrgQ', '한빛', { delay: 60 }); await mem.waitForSelector('#tmOrgList [data-tm="pick-org"]'); await settle(mem);
    await shot('findq', { q: '#tmOrgQ', pick: '#tmOrgList [data-tm="pick-org"]' });
    await tm(mem, 'pick-org'); await mem.waitForSelector('#askDialog[open]');
    await shot('joinname', { input: '#askInput', yes: '#askYes' });
    await mem.click('#askYes'); await answer(mem, ''); await settle(mem);
    // 치프가 승인(찾아 가입은 승인 필요, 초대 링크는 명단 이름이면 바로 가입)
    await tm(chief, 'reload'); await chief.waitForSelector('#teamBody [data-tm="approve"]'); await tm(chief, 'approve'); await settle(chief);
    await tm(mem, 'reload');
    await mem.waitForSelector('#tmOpenReq'); await mem.evaluate(() => scrollTo(0, 0));
    await shot('lock', { btn: '#tmOpenReq' });
    // 잠금 풀기 → 정펠로도 신청
    await chief.evaluate(() => api('PATCH', tmPath(), { levelLead: [null, null, null, null] }));
    const jp = others.find(o => o[0] === 'm4')[3];
    await jp.evaluate(({ orgId, pid }) => api('PUT', `/orgs/${orgId}/periods/${pid}/requests/me`, { off: [9, 31], want: [] }), { orgId, pid });
    await tm(mem, 'reload'); await mem.waitForSelector('#tmOpenReq:not(.wait)'); await settle(mem);
    await shot('home', { btn: '#tmOpenReq' });
    await tm(mem, 'open-req'); await mem.waitForSelector('#tmDlg[open] .tm-guide'); await settle(mem);
    await shot('dlg', { off: '#tmDlg .tm-mode.m-off', want: '#tmDlg .tm-mode.m-want', guide: '#tmDlg .tm-guide' });
    // 달력이 보이도록 신청 창을 내림
    const scrollTo = sel => mem.evaluate(sel => { const d = document.querySelector('#tmDlg'), e = document.querySelector(sel); d.scrollTop = e.getBoundingClientRect().top - d.getBoundingClientRect().top + d.scrollTop - 12; }, sel);
    await tm(mem, 'mode', '[data-m="off"]'); await scrollTo('#tmDlg .tm-modes');
    await shot('calendar', { off: '#tmDlg .tm-mode.m-off', grid: '#tmDlg .tm-grid' });
    await tm(mem, 'day', '[data-d="8"]'); await tm(mem, 'day', '[data-d="9"]'); await scrollTo('#tmDlg .tm-modes');
    await shot('off', { d8: '#tmDlg .tm-day[data-d="8"]', d9: '#tmDlg .tm-day[data-d="9"]', off: '#tmDlg .tm-mode.m-off' });
    await tm(mem, 'mode', '[data-m="want"]'); await tm(mem, 'day', '[data-d="15"]'); await tm(mem, 'day', '[data-d="22"]'); await scrollTo('#tmDlg .tm-modes');
    await shot('want', { want: '#tmDlg .tm-mode.m-want', d15: '#tmDlg .tm-day[data-d="15"]', d22: '#tmDlg .tm-day[data-d="22"]' });
    await tm(mem, 'mode', '[data-m="off"]'); await tm(mem, 'dow', '[data-w="2"]'); await scrollTo('#tmDlg .tm-modes');
    await shot('dow', { off: '#tmDlg .tm-mode.m-off', tue: '#tmDlg .tm-dowb[data-w="2"]' });
    // 길게 누르기: 23일(다른 사람 당직 희망 2명)
    const touch = (type, d) => mem.evaluate(({ type, d }) => { const e = document.querySelector(`#tmDlg .tm-day[data-d="${d}"]`), r = e.getBoundingClientRect();
      e.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', clientX: r.x + 5, clientY: r.y + 5 })); }, { type, d });
    await touch('pointerdown', 23); await mem.waitForTimeout(700);
    await shot('tip', { d23: '#tmDlg .tm-day[data-d="23"]', tip: '#tmCtip' });
    await touch('pointerup', 23); await mem.evaluate(() => { tmTip.longPressed = false; teamHideCountTip(); });
    await mem.fill('#tmNote', '8~9일 학회'); await scrollTo('#tmDlg .tm-count');
    await shot('memo', { note: '#tmNote', submit: '#tmDlg [data-tm="submit"]' });
    await tm(mem, 'submit'); await settle(mem); await mem.waitForSelector('#tmDlg[open]', { state: 'detached' }).catch(() => {});
    await mem.evaluate(() => scrollTo(0, 0));
    await shot('done', { btn: '#tmOpenReq', board: '#teamBody .tm-board' });
    // ── 치프: 반영 → 생성 → 확정·공개
    await chief.click('#tabs [data-tab="people"]'); await chief.click('#btnSample'); if (await chief.locator('#askDialog[open]').count()) await answer(chief);
    await chief.evaluate(() => {   // 샘플 명단(영문 이름)을 한국어 이름으로. 구성원 4명은 신청 내용만 쓰도록 조건을 비움
      const KO = ['한교수', '정펠로', '이레지', '강펠로', '윤펠로', '박전공', '최전공', '서전공', '임전공', '조전공', '신인턴', '오인턴'];
      state.people.forEach((P, i) => { P.name = KO[i]; if (['정펠로', '이레지', '박전공', '최전공'].includes(P.name)) Object.assign(P, { wish: '', avoid: '', avail: '', max: '', wishDow: blankPerson().wishDow, exDow: blankPerson().exDow }); });
      renderRoster(); scheduleSave(); });
    await settle(chief); await chief.click('#tabs [data-tab="team"]');
    await tm(chief, 'reload'); await chief.waitForSelector('#teamBody [data-tm="check"]');
    await chief.waitForFunction(() => team.reqs && team.reqs.all && team.reqs.all.filter(x => x.request).length >= 4);
    for (const id of await chief.evaluate(() => team.reqs.all.filter(x => x.request).map(x => x.memberId))) { await tm(chief, 'check', `[data-id="${id}"]`); await settle(chief); }
    await tm(chief, 'apply'); while (await chief.locator('#askDialog[open]').count()) await answer(chief);
    await settle(chief); await chief.click('#abGen');
    await chief.waitForFunction(() => state.result && !document.querySelector('#btnGenerate').disabled, null, { timeout: 180000 });
    await chief.click('#tabs [data-tab="team"]'); await tm(chief, 'publish');
    while (await chief.locator('#askDialog[open]').count()) await answer(chief);
    await settle(chief);
    // ── 구성원: 내 당직 · 확정 당직표
    await tm(mem, 'reload'); await mem.waitForSelector('#teamBody [data-tm="view-sched"]'); await settle(mem);
    await mem.locator('#teamBody .tm-period').scrollIntoViewIfNeeded();
    await shot('mine', { my: '#teamBody .tm-my', view: '#teamBody [data-tm="view-sched"]' });
    await tm(mem, 'view-sched'); await mem.waitForSelector('body.shared-mode', { timeout: 10000 }); await settle(mem);
    await shot('sched', {});
    await mem.evaluate(() => { const e = document.querySelector('.cal, #calendar, .cal-grid, table'); if (e) e.scrollIntoView({ block: 'start' }); });
    await shot('sched2', {});
    fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ ym: { y: ym.year, m: ym.month }, shots: manifest }, null, 1));
    console.log('done', Object.keys(manifest).join(','));
  } catch(e){ console.log('ERROR', e.stack); }
  await b.close(); srv.kill(); fs.rmSync(dataDir, { recursive: true, force: true });
})();
