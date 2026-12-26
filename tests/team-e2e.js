/*
 * 팀 모드 종단 테스트 (Playwright + 개발용 팀 서버)
 * 실행: (cd server && npm ci) && node tests/team-e2e.js
 * 임시 DB로 server/server.js 를 DEV_LOGIN=1 로 띄우고, 치프·구성원 두 브라우저로 전체 흐름을 확인합니다.
 *   T1 로그인 전 화면(카카오·구글·DEV) · 방문 통계 미로드 · 팀 버튼
 *   T2 동의 → 소속 만들기 → 초대 링크
 *   T3 구성원: /join/코드 → 로그인 → 동의 → 가입 신청(대기)
 *   T4 치프: 승인(명단 이름) → 다음 달 열기
 *   T5 구성원: 휴무·당직 희망 고르고 제출
 *   T5i 레벨별 신청 시작일 전: 버튼 잠김 · 달력 보기만 · 제출 거절
 *   T6 치프: 제출 현황·확인 표시 → 명단에 반영(없는 이름 추가) → 제외일·희망일 확인
 *   T5d 요일 신청 → 반영하면 제외요일·희망요일
 *   T6b 근무자 창·목록에 제출 메모, 유일한 치프는 [구성원으로] 없음
 *   T7p 사전 공개 → 구성원 의견·이의 없음 → 치프 현황
 *   T7 치프: 생성 → 확정·공개 → 구성원: 확정 당직표 보기(공유 화면, 내 이름 강조), T7b 링크 복사
 *   T7d 신청 받는 달이 여러 개면 달마다 큰 버튼(중복 정보 없음)
 *   T8 다른 달 결과는 공개 거절 · 마감 뒤 구성원 제출 불가
 *   T9b 초대 코드(4자) + 명단 이름이면 바로 가입
 *   T9 일본어 화면: 팀 영역에 한글 없음 · 서버 오류 문구 번역
 *   T10 탈퇴(유일한 치프 보호) · 로그아웃
 */
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), os = require('os');
const ROOT = path.join(__dirname, '..');
const PORT = 3390 + Math.floor(Math.random() * 50), BASE = `http://127.0.0.1:${PORT}`;
const results = []; const log = (id, ok, msg = '') => { results.push({ id, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + ' — ' + msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dutyteam-e2e-'));
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'server'), env: { ...process.env, NODE_ENV: 'development', DEV_LOGIN: '1', PORT: String(PORT), HOSTNAME_BIND: '127.0.0.1', STATIC_DIR: ROOT, DATA_DIR: dataDir, BASE_URL: BASE }, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = ''; srv.stdout.on('data', d => srvLog += d); srv.stderr.on('data', d => srvLog += d);
  for (let i = 0; i < 50; i++){ try { if ((await fetch(BASE + '/api/health')).ok) break; } catch(e){} await sleep(100); }

  const b = await chromium.launch();
  const mk = async (locale = 'ko-KR') => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, locale });
    const p = await ctx.newPage(); p.errs = []; p.reqs = [];
    p.on('pageerror', e => p.errs.push('pageerror: ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/the server responded with a status of 4\d\d/.test(m.text())) p.errs.push('console: ' + m.text()); });
    p.on('dialog', d => { p.errs.push('native dialog: ' + d.message()); d.dismiss(); });
    p.on('request', r => p.reqs.push(r.url()));
    return p;
  };
  const tb = p => p.locator('#teamBody');
  const answer = async (p, value, yes = true) => {
    await p.waitForSelector('#askDialog[open]');
    if (value !== undefined) await p.fill('#askInput', value);
    await p.click(yes ? '#askYes' : '#askNo'); await p.waitForTimeout(250);
  };
  const tm = (p, act, extra = '') => p.click(`:is(#teamBody,#tmDlg[open]) [data-tm="${act}"]${extra}`);
  const settle = p => p.waitForTimeout(400);

  const chief = await mk(), mem = await mk();
  try {
    // T1
    await chief.goto(BASE + '/');
    await chief.waitForSelector('#teamBody .tm-kakao');
    const t1 = await chief.evaluate(() => ({ team: !document.querySelector('#teamCard').classList.contains('hidden'), btn: !document.querySelector('#btnTeam').classList.contains('hidden'),
      google: !!document.querySelector('#teamBody .tm-google'), dev: !!document.querySelector('#tmDevId'), robots: document.querySelector('meta[name=robots]').content,
      foot: [...document.querySelectorAll('.foot-local,.foot-team,.stats-note,#teamLink')].map(e => e.className.split(' ')[0] + ':' + (getComputedStyle(e).display !== 'none')).join(',') }));
    const gc = chief.reqs.some(u => /goatcounter|gc\.zgo/.test(u));
    log('T1 로그인 전: 팀 카드·버튼·카카오/구글·DEV·검색 노출(index)·통계 미로드', t1.team && t1.btn && t1.google && t1.dev && /^index/.test(t1.robots) && !gc && t1.foot === 'guide-link:false,stats-note:false,foot-local:false,foot-team:true,foot-team:true', JSON.stringify(t1));

    // T2
    await chief.fill('#tmDevId', 'chief1'); await chief.fill('#tmDevName', '김치프'); await tm(chief, 'devlogin');
    await chief.waitForSelector('#tmAgree');
    await tm(chief, 'consent'); await settle(chief);
    const noAgree = await chief.locator('#toast').textContent();
    await chief.check('#tmAgree'); await tm(chief, 'consent');
    await chief.waitForSelector('#teamBody [data-tm="new-org"]');
    await tm(chief, 'new-org'); await answer(chief, '테스트병원 내과'); await answer(chief, '김치프');
    await chief.waitForSelector('#tmInvite', { state: 'attached' });
    const invite = await chief.inputValue('#tmInvite');
    log('T2 동의 필수 → 소속 만들기 → 초대 링크', /동의 칸/.test(noAgree) && /\/join\/[A-Z]{2}[0-9]{2}$/.test(invite) && /^[A-Z]{2}[0-9]{2}$/.test(await chief.locator('#tmCode').textContent()) && /테스트병원 내과/.test(await tb(chief).textContent()), invite);

    // T3
    await mem.goto(invite);
    await mem.waitForSelector('#tmDevId');
    const keepJoin = new URL(mem.url()).searchParams.get('join');
    await mem.fill('#tmDevId', 'mem1'); await mem.fill('#tmDevName', '이레지'); await tm(mem, 'devlogin');
    await mem.waitForSelector('#tmAgree'); await mem.check('#tmAgree'); await tm(mem, 'consent');
    // 동의 직후 ?join= 이 남아 있었다면 가입 대화상자가 자동으로 열림 — dev-login 은 /?team=1 로 돌아오므로 코드는 수동 입력
    await settle(mem);
    if (await mem.locator('#askDialog[open]').count()) await answer(mem, undefined, false);   // 초대 코드 대신 소속 찾기로
    const findJoin = async (q, name) => {
      await tm(mem, 'find-org'); await mem.fill('#tmOrgQ', q);
      await mem.waitForSelector('#tmOrgList [data-tm="pick-org"]'); await tm(mem, 'pick-org');
      await answer(mem, name); await answer(mem, 'R2'); await settle(mem);
    };
    await findJoin('병원 내', '이레지');
    const notListed = await mem.locator('#toast').textContent();   // 치프가 명단에 등록하기 전에는 찾기로 가입 불가
    // 치프: 구성원 명단에 이름 등록
    await tm(chief, 'add-names'); await answer(chief, '이레지[2,1.5,7], 박인턴'); await settle(chief);
    // 구성원 명단: 박인턴(3번째)을 끌어 이레지(2번째) 위로 → 서버에 저장 → 다시 불러와도 유지 → 원래대로
    const dragTo = async (fromIdx, toIdx) => {
      await chief.evaluate(() => { const d = document.querySelector('#teamBody details.tm-box'); if (d) d.open = true; });
      await chief.locator('#tmPeople').evaluate(e => e.scrollIntoView({ block: 'center' }));   // 화면 밖이면 마우스가 닿지 않음
      const h = await chief.locator('#tmPeople .drag-h').nth(fromIdx).boundingBox(), r = await chief.locator('#tmPeople tbody tr').nth(toIdx).boundingBox();
      await chief.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await chief.mouse.down();
      await chief.mouse.move(h.x + 5, r.y + r.height * 0.3, { steps: 8 }); await chief.mouse.move(h.x + 5, r.y + r.height * 0.2, { steps: 2 }); await chief.mouse.up();
      await settle(chief);
    };
    await dragTo(2, 1);
    await tm(chief, 'reload'); await settle(chief);
    const pOrder = await chief.evaluate(() => team.org.people.map(x => x.name).join(','));
    await dragTo(2, 1); await settle(chief);
    const ppl = await chief.evaluate(() => team.org.people.map(x => x.name + (x.level || '') + ':' + (x.status || '-')).join(','));
    await findJoin('테스트', '이레지');
    const t3 = await tb(mem).textContent();
    log('T3 소속 찾기: 명단에 없는 이름 거절 → 치프가 이름[조건] 등록·끌어서 순서 바꾸기 → 가입 신청(승인 대기)', !!keepJoin && /명단에 없습니다/.test(notListed) && ppl === '김치프:active,이레지2:-,박인턴:-' && pOrder === '김치프,박인턴,이레지' && /승인 대기/.test(t3) && /가입을 신청했습니다/.test(t3), JSON.stringify({ keepJoin, notListed, ppl, pOrder }));

    // T4
    await tm(chief, 'reload'); await chief.waitForSelector('#teamBody [data-tm="approve"]');
    await tm(chief, 'approve');
    await settle(chief);
    // 이레지의 한도: 휴무 1일, 당직 2일 (칸을 고치면 바로 저장)
    const pid = await chief.evaluate(() => team.org.people.find(x => x.name === '이레지').id);
    await chief.evaluate(() => { const d = document.querySelector('#teamBody details.tm-box'); if (d) d.open = true; });
    await chief.fill(`.tm-lim[data-pid="${pid}"][data-k="offMax"]`, '1'); await chief.press(`.tm-lim[data-pid="${pid}"][data-k="offMax"]`, 'Tab'); await settle(chief);
    await chief.fill(`.tm-lim[data-pid="${pid}"][data-k="wantMax"]`, '2'); await chief.press(`.tm-lim[data-pid="${pid}"][data-k="wantMax"]`, 'Tab'); await settle(chief);
    if (process.env.TEAM_SHOTS) await chief.locator('#teamBody details.tm-box').first().screenshot({ path: path.join(process.env.TEAM_SHOTS, 'members.png') });
    const lim = await chief.evaluate(() => { const x = team.org.people.find(y => y.name === '이레지'); return x.offMax + '/' + x.wantMax + '/' + x.status; });
    await tm(chief, 'new-period'); await answer(chief); await answer(chief, '');   // 기본 연월, 마감일 없음
    await chief.waitForSelector('#tmOpenReq');
    const per = await chief.evaluate(() => team.org.periods[0]);
    const nm = await chief.evaluate(() => nextMonth());
    log('T4 승인(이름 입력 없이) · 한도 지정 → 다음 달 열기', lim === '1/2/active' && per && per.year === nm.y && per.month === nm.m && per.status === 'open' && /1\/2|1명|2명/.test(await tb(chief).textContent()), JSON.stringify({ per, lim }));

    // T5
    await tm(mem, 'reload'); await mem.waitForSelector('#tmOpenReq');
    await tm(mem, 'open-req'); await mem.waitForSelector('#tmDlg[open] .tm-guide');
    const guide = await mem.locator('#tmDlg .tm-guide').textContent();
    const SHOTS = process.env.TEAM_SHOTS;   // 화면 확인용(선택): TEAM_SHOTS=폴더
    if (SHOTS) await mem.screenshot({ path: path.join(SHOTS, 'req-dialog.png') });
        await tm(mem, 'day', '[data-d="3"]'); await tm(mem, 'day', '[data-d="4"]');   // 한도 1일 → 4일은 안 들어감
    const limMsg = await mem.locator('#toast').textContent(), cnt1 = await mem.locator('#tmCount').textContent();
    await tm(mem, 'mode', '[data-m="want"]'); await tm(mem, 'day', '[data-d="10"]'); await tm(mem, 'day', '[data-d="4"]'); await tm(mem, 'day', '[data-d="11"]');   // 당직 한도 2일 → 11일은 안 들어감
    // 요일: 토요일 휴무 희망 → 같은 토요일을 당직 희망으로 누르면 옮겨 감 → 다시 휴무로, 수요일 당직 희망
    const dowAbove = await mem.evaluate(() => { const b = [...document.querySelectorAll('#tmDlg .tm-grid .tm-dowb')], d1 = document.querySelector('#tmDlg .tm-day[data-d="1"]'); const first = new Date(team.reqs.period.year, team.reqs.period.month - 1, 1).getDay(); const x = e => Math.round(e.getBoundingClientRect().left); return b.length === 7 && x(b[first]) === x(d1); });
    const dw = async (m, w) => { await tm(mem, 'mode', `[data-m="${m}"]`); await tm(mem, 'dow', `[data-w="${w}"]`); };
    await dw('off', 6); await dw('want', 6); await dw('off', 6); await dw('want', 3); await dw('want', 1); await dw('clear', 1);
    if (SHOTS) await mem.locator('#tmDlg').screenshot({ path: path.join(SHOTS, 'req-dialog-dow.png') });
    const dowPick = await mem.evaluate(() => [[...team.pick.offDow], [...team.pick.wantDow]]);
    await mem.fill('#tmNote', '학회'); await tm(mem, 'submit'); await settle(mem);
    const mine = await mem.evaluate(() => team.reqs.mine);
    log('T5d 요일 = 달력 머리줄(열 맞춤, 고른 항목대로) · 휴무 토 · 당직 수', dowAbove && JSON.stringify(dowPick) === '[[6],[3]]' && JSON.stringify(mine.offDow) === '[6]' && JSON.stringify(mine.wantDow) === '[3]' && /매주 토/.test(await mem.locator('#teamBody .tm-open').textContent()), JSON.stringify({ dowPick, offDow: mine.offDow, wantDow: mine.wantDow }));
    const dlgClosed = !(await mem.locator('#tmDlg[open]').count());
    if (SHOTS) await mem.locator('#teamBody .tm-period').screenshot({ path: path.join(SHOTS, 'period.png') });
    const board = await mem.locator('#teamBody .tm-board').textContent();
    const memSees = await mem.evaluate(() => JSON.stringify(team.reqs.board) + (team.reqs.all ? 'ALL' : ''));
    log('T5 신청 창(안내·달력·메모)에서 한도 안 제출 → 제출 현황(날짜는 비공개)', /휴무 희망 1일까지/.test(guide) && dlgClosed && /✔ 이레지/.test(board) && /김치프/.test(board) && !/ALL|"off"/.test(memSees) && /최대 1일/.test(limMsg) && /1\/1/.test(cnt1) && mine && JSON.stringify(mine.off) === '[3]' && JSON.stringify(mine.want) === '[4,10]' && mine.note === '학회', JSON.stringify({ mine, limMsg, cnt1, board, guide }));
    // T5g 날짜별 다른 사람 신청 인원: 치프가 3일 휴무·5일 당직 희망 → 구성원 달력에 마우스를 올리면 인원(이름 없음)
    await chief.evaluate(() => api('PUT', tmPPath('/requests/me'), { off: [3], want: [5] }));
    await tm(mem, 'reload'); await mem.waitForSelector('#tmOpenReq'); await tm(mem, 'open-req'); await mem.waitForSelector('#tmDlg[open] .tm-guide');
    await mem.hover('#tmDlg .tm-day[data-d="3"]'); await mem.waitForTimeout(100);
    const tip3 = await mem.evaluate(() => { const e = document.querySelector('#tmCtip'); return e && !e.classList.contains('hidden') ? e.textContent : ''; });
    await mem.hover('#tmDlg .tm-day[data-d="5"]'); await mem.waitForTimeout(100); const tip5 = await mem.locator('#tmCtip').textContent();
    await mem.hover('#tmDlg .tm-day[data-d="12"]'); await mem.waitForTimeout(100); const tip12 = await mem.locator('#tmCtip').textContent();
    const sel3 = await mem.evaluate(() => team.pick.off.has(3));
    // 휴대폰: 길게 누르면 인원이 보이고, 그 뒤의 클릭은 선택을 바꾸지 않음
    await mem.mouse.move(0, 0); await mem.waitForTimeout(50);
    const touch = type => mem.evaluate(type => { const e = document.querySelector('#tmDlg .tm-day[data-d="5"]'), r = e.getBoundingClientRect();
      e.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', clientX: r.x + 5, clientY: r.y + 5 })); }, type);
    await touch('pointerdown'); await mem.waitForTimeout(600);
    const lp = await mem.evaluate(() => { const e = document.querySelector('#tmCtip'); return e.classList.contains('hidden') ? '' : e.textContent; });
    await touch('pointerup'); await tm(mem, 'day', '[data-d="5"]'); const lpSel = await mem.evaluate(() => team.pick.off.has(5) || team.pick.want.has(5));
    if (SHOTS) await mem.locator('#tmDlg').screenshot({ path: path.join(SHOTS, 'req-count-tip.png') });
    await tm(mem, 'close-req'); await settle(mem);
    log('T5h 휴대폰 길게 누르기 → 인원 표시 · 선택 안 바뀜', /당직 희망 1명/.test(lp) && !lpSel, JSON.stringify({ lp, lpSel }));
    log('T5g 날짜에 마우스 → 다른 사람 신청 인원(이름 없음)', /휴무 희망 1명 · 당직 희망 0명/.test(tip3) && /휴무 희망 0명 · 당직 희망 1명/.test(tip5) && /아직 다른 사람 신청 없음/.test(tip12) && !/김치프/.test(tip3) && sel3, JSON.stringify({ tip3, tip5, tip12 }));
    if (await mem.locator('#askDialog[open]').count()) await answer(mem);   // [닫기] 확인 창이 떠 있으면 닫기
    if (await mem.locator('#tmDlg[open]').count()) await mem.evaluate(() => document.querySelector('#tmDlg').close());
    // T5j 구성원 사용법 영상 버튼 → 세로 영상(언어 버튼 없음), ? 버튼도 구성원 영상
    await tm(mem, 'member-video'); await mem.waitForSelector('#guideDialog[open]');
    const vid1 = await mem.evaluate(() => ({ src: document.querySelector('#guideVideo').getAttribute('src'), lang: document.querySelector('#guideDialog .vd-lang').classList.contains('hidden'), title: document.querySelector('#guideTitle').textContent,
      ratio: (r => (r.height / r.width).toFixed(2))(document.querySelector('#guideVideo').getBoundingClientRect()) }));
    await mem.click('#guideClose'); await mem.waitForTimeout(200); await mem.evaluate(() => document.querySelector('#btnGuide').click()); await mem.waitForSelector('#guideDialog[open]'); const vid0 = await mem.evaluate(() => document.querySelector('#guideVideo').getAttribute('src')); await mem.click('#guideClose'); await mem.waitForTimeout(200); await mem.click('#btnHelp'); await mem.waitForSelector('#guideDialog[open]');
    const vid2 = await mem.evaluate(() => document.querySelector('#guideVideo').getAttribute('src')); await mem.click('#guideClose'); await mem.waitForTimeout(200);
    const vidOk = await mem.evaluate(src => fetch(src, { redirect: 'manual' }).then(r => r.type === 'opaqueredirect' || r.ok), vid1.src);
    log('T5j 구성원 사용법 영상 버튼 · ? 버튼 → 세로 구성원 영상', /member-guide-ko\.mp4$/.test(vid1.src) && vid1.lang && /구성원 사용법 영상/.test(vid1.title) && +vid1.ratio > 1.5 && /member-guide-ko/.test(vid2) && /guide-ko-30s/.test(vid0) && vidOk, JSON.stringify({ vid1, vid0, vid2, vidOk }));
    // T5i 레벨별 신청 시작일: 치프가 Lv2(이레지)를 '1일 0일 전부터'로 → 다음 달은 아직 시작 전 → 버튼 잠김, 달력은 보기만(인원은 보임)
    await chief.evaluate(() => { const d = document.querySelector('#tmLeadBox'); if (d) d.open = true; });
    await chief.fill('#tmLeadBox .tm-leadm[data-l="2"]', '1'); await chief.fill('#tmLeadBox .tm-leadd[data-l="2"]', '31'); await tm(chief, 'save-lead'); await settle(chief);   // 1개월 전 31일 → 다음 달 신청은 이번 달 마지막 날부터(그달 마지막 날에 돌리면 이미 열려 실패)
    const leadSaved = await chief.evaluate(() => JSON.stringify(team.org.levelLead) + '|' + document.querySelector('#tmLeadBox').textContent);
    await tm(mem, 'reload'); await mem.waitForSelector('#tmOpenReq'); await settle(mem);
    const lockBtn = await mem.evaluate(() => { const e = document.querySelector('#tmOpenReq'); return { wait: e.classList.contains('wait'), txt: e.textContent }; });
    await tm(mem, 'open-req'); await mem.waitForSelector('#tmDlg[open] .tm-grid');
    const lockDlg = await mem.evaluate(() => ({ guide: !!document.querySelector('#tmDlg .tm-guide'), submit: !!document.querySelector('#tmDlg [data-tm="submit"]'), now: (document.querySelector('#tmDlg .tm-now') || {}).textContent || '', count: !!document.querySelector('#tmDlg #tmCount') }));
    await mem.hover('#tmDlg .tm-day[data-d="3"]'); await mem.waitForTimeout(100); const lockTip = await mem.locator('#tmCtip').textContent();
    const offBefore = await mem.evaluate(() => [...team.pick.off].join());
    await mem.click('#tmDlg .tm-day[data-d="20"]', { force: true }); const offAfter = await mem.evaluate(() => [...team.pick.off, ...team.pick.want].includes(20));
    const lockPut = await mem.evaluate(() => api('PUT', tmPPath('/requests/me'), { off: [3], want: [] }).then(() => 'ok', e => e.message));
    await tm(mem, 'close-req'); await settle(mem);
    if (SHOTS) await chief.locator('#tmLeadBox').screenshot({ path: path.join(SHOTS, 'lead-box.png') });
    await chief.fill('#tmLeadBox .tm-leadm[data-l="2"]', ''); await chief.fill('#tmLeadBox .tm-leadd[data-l="2"]', ''); await tm(chief, 'save-lead'); await settle(chief);
    await tm(mem, 'reload'); await mem.waitForSelector('#tmOpenReq'); await settle(mem);
    const unlocked = await mem.evaluate(() => !document.querySelector('#tmOpenReq').classList.contains('wait') && team.reqs.period.editable);
    log('T5i 레벨별 신청 시작일 전: 버튼 잠김 · 달력 보기만(인원 보임) · 제출 거절 → 풀면 다시 신청', /\[null,\[1,31\],null,null\]/.test(leadSaved) && /월 [0-9]+일/.test(leadSaved) && lockBtn.wait && /신청 가능/.test(lockBtn.txt) && !lockDlg.guide && !lockDlg.submit && !lockDlg.count && /🔒/.test(lockDlg.now) && /휴무 희망 1명/.test(lockTip) && !offAfter && /신청할 수 있습니다/.test(lockPut) && unlocked, JSON.stringify({ leadSaved: leadSaved.slice(0, 40), lockBtn, lockDlg, lockTip, offBefore, offAfter, lockPut, unlocked }));

    // T6
    // 구성원 화면: 팀 카드만 보임(탭·하단 바·명단 없음). 치프는 탭으로 이동
    const mh = await mem.evaluate(() => ({ cls: document.body.classList.contains('member-home'), roster: !!document.querySelector('#rosterCard').offsetParent, bar: !!document.querySelector('#actbar').offsetParent,
      tabs: [...document.querySelectorAll('#tabs [data-tab]')].filter(b => b.offsetParent).map(b => b.dataset.tab).join(','), btns: [...document.querySelectorAll('button')].filter(b => b.offsetParent).length }));
    const ch = await chief.evaluate(() => ({ cls: document.body.classList.contains('member-home'), tab: document.body.dataset.tab, lay: document.body.classList.contains('lay-tabs') }));
    log('T5a 구성원 화면은 팀 카드만 · 치프는 탭 화면', mh.cls && !mh.roster && !mh.bar && mh.tabs === '' && mh.btns <= 20 && !ch.cls && ch.tab === 'team' && ch.lay, JSON.stringify({ mh, ch }));
    // 쉬운 화면: 구성원에게 보이는 버튼은 신청 버튼 중심(가입·나가기는 접힘), 치프에게는 [다음 할 일]
    const ux = await mem.evaluate(() => { const vis = sel => [...document.querySelectorAll(sel)].filter(e => e.checkVisibility()).length;
      return { join: vis('#teamBody [data-tm="join"],#teamBody [data-tm="new-org"],#teamBody [data-tm="find-org"]'), leave: vis('#teamBody [data-tm="leave"]'), big: vis('#teamBody .tm-big'), badges: vis('header .badges') }; });
    const next = await chief.locator('#teamBody .tm-next').textContent().catch(() => '');
    log('T5e 쉬운 화면: 구성원은 큰 신청 버튼만 · 치프는 다음 할 일', ux.join === 0 && ux.leave === 0 && ux.big === 1 && ux.badges === 0 && /다음 할 일/.test(next), JSON.stringify({ ux, next }));
    // 가입 QR코드: 초대 링크(/join/코드)를 담은 QR과 코드·기한
    await chief.evaluate(() => document.querySelectorAll('#teamBody details.tm-box').forEach(d => d.open = true));
    await chief.click('#teamBody .tm-invite [data-tm="invite-qr"]'); await chief.waitForSelector('#tmDlg[open] #tmQR svg');
    const qr = await chief.evaluate(() => ({ svg: !!document.querySelector('#tmQR svg path'), code: document.querySelector('#tmDlg .tm-code b').textContent, inv: team.org.inviteCode, save: !!document.querySelector('#tmDlg [data-tm="save-qr"]') }));
    const [dlq] = await Promise.all([chief.waitForEvent('download'), chief.click('#tmDlg [data-tm="save-qr"]')]);
    await chief.click('#tmDlg [data-tm="close-dlg"]');
    log('T5f 가입 QR코드 창 · 이미지 저장', qr.svg && qr.code === qr.inv && qr.save && /^invite-[A-Z]{2}[0-9]{2}\.png$/.test(dlq.suggestedFilename()), JSON.stringify({ ...qr, file: dlq.suggestedFilename() }));
    await chief.click('#tabs [data-tab="people"]');
    await chief.click('#btnSample'); if (await chief.locator('#askDialog[open]').count()) await answer(chief);
    await settle(chief);
    // 근무자 명단: 1번 손잡이를 끌어 3번 아래에 놓기
    const before = await chief.evaluate(() => state.people.slice(0, 4).map(p => p.name));
    const h0 = await chief.locator('#rosterList .drag-h').first().boundingBox(), r2 = await chief.locator('#rosterList .pl-row').nth(2).boundingBox();
    await chief.mouse.move(h0.x + h0.width / 2, h0.y + h0.height / 2); await chief.mouse.down();
    await chief.mouse.move(h0.x + 5, r2.y + r2.height * 0.6, { steps: 8 }); await chief.mouse.move(h0.x + 5, r2.y + r2.height * 0.8, { steps: 2 }); await chief.mouse.up();
    const after = await chief.evaluate(() => state.people.slice(0, 4).map(p => p.name));
    log('T5b 근무자 명단 끌어서 순서 바꾸기', JSON.stringify(after) === JSON.stringify([before[1], before[2], before[0], before[3]]), JSON.stringify({ before, after }));
    await chief.click('#tabs [data-tab="team"]');
    await tm(chief, 'reload'); await chief.waitForSelector('#teamBody [data-tm="check"]');
    await chief.waitForFunction(() => team.reqs && team.reqs.all && team.reqs.all.some(x => x.displayName === '이레지'));
    const leeId = await chief.evaluate(() => team.reqs.all.find(x => x.displayName === '이레지').memberId);   // 치프도 신청했으므로(T5g) 이레지 줄을 골라 누름
    await tm(chief, 'check', `[data-id="${leeId}"]`); await settle(chief);
    const checked = await chief.evaluate(() => team.reqs.all.find(x => x.displayName === '이레지').request.checkedAt);
    await tm(chief, 'apply'); await answer(chief); await answer(chief);   // 반영 확인 → 없는 이름 추가
    await settle(chief);
    const t6 = await chief.evaluate(() => { const P = state.people.find(p => p.name === '이레지'); return { dow: P && P.exDow.map(Number).join('') + '/' + P.wishDow.map(Number).join(''), y: state.settings.year, m: state.settings.month, avoid: P && P.avoid, wish: P && P.wish, lv: P && [P.level, P.weight, P.max].join('/'), n: state.people.length }; });
    log('T6 확인 표시 → 명단에 반영(없는 이름 추가)', !!checked && t6.y === nm.y && t6.m === nm.m && t6.avoid === '3' && t6.wish === '4, 10' && t6.dow === '0000001/0001000' && t6.lv === '2/1.5/7', JSON.stringify(t6));

    // T6b 근무자 목록·근무자 창에 제출 메모 · 유일한 치프는 [구성원으로] 없음 · 신청 한도 이름
    const t6b = await chief.evaluate(() => { const i = state.people.findIndex(p => p.name === '이레지'); openPS(i);
      const r = { memo: (document.querySelector('#psDlg .ps-memo') || {}).textContent || '', chip: !!document.querySelector('#rosterList .pl-chip.memo[title="학회"]') }; closePS();
      const th = [...document.querySelectorAll('#tmPeople th')].map(e => e.textContent).join('|');
      const roleBtns = [...document.querySelectorAll('#tmPeople [data-tm="role"]')].map(b => b.dataset.role);
      return { ...r, lim: /휴무 신청 한도/.test(th) && /당직 신청 한도/.test(th), demote: roleBtns.includes('member') }; });
    log('T6b 제출 메모 표시 · 유일한 치프 보호 · 신청 한도 이름', /학회/.test(t6b.memo) && t6b.chip && t6b.lim && !t6b.demote, JSON.stringify(t6b));

    // T7
    const afterApply = await chief.evaluate(() => document.body.dataset.tab);   // 반영 뒤에는 근무자 탭
    await chief.click('#abGen');
    await chief.waitForFunction(() => state.result && !document.querySelector('#btnGenerate').disabled, null, { timeout: 120000 });
    const genTab = await chief.evaluate(() => document.body.dataset.tab);
    await chief.click('#tabs [data-tab="team"]');
    // T7p 사전 공개 → 구성원: 내 당직(초안)·초안 보기·의견(치프에게만)·이의 없음 → 치프: 의견·현황
    await tm(chief, 'preview', '>> nth=0'); await answer(chief); await settle(chief);
    await chief.waitForFunction(() => team.sched && team.sched.preview);
    await tm(mem, 'reload'); await mem.waitForSelector('#tmPreview [data-tm="view-preview"]');
    const pv1 = await mem.evaluate(() => ({ my: (document.querySelector('#tmPreview .tm-my-h') || {}).textContent || '', pub: !!document.querySelector('#teamBody [data-tm="view-sched"]') }));
    await mem.fill('#tmCmt', '3일은 꼭 비워 주세요'); await mem.selectOption('#tmCmtDay', '3'); await tm(mem, 'cmt-add');
    await mem.waitForFunction(() => document.querySelectorAll('#tmPreview .tm-cms li').length === 1);
    await mem.fill('#tmCmt', '개인 사정 메모'); await mem.check('#tmCmtPriv'); await tm(mem, 'cmt-add');
    await mem.waitForFunction(() => document.querySelectorAll('#tmPreview .tm-cms li').length === 2);
    await tm(mem, 'ack'); await mem.waitForSelector('#tmPreview .tm-ack-on');
    const pv2 = await mem.evaluate(() => ({ day: (document.querySelector('#tmPreview .tm-cm-day') || {}).textContent || '', priv: !!document.querySelector('#tmPreview .tm-cm-priv'), ack: team.cmts.acks }));
    await chief.evaluate(async () => { await teamRefresh(); });
    const pv3 = await chief.evaluate(() => ({ n: document.querySelectorAll('#tmPreview .tm-cms li').length, names: team.cmts.acks.names, next: (document.querySelector('#teamBody .tm-steps') || {}).textContent || '', priv: !!document.querySelector('#tmCmtPriv') }));
    await tm(mem, 'view-preview'); await mem.waitForSelector('body.shared-mode', { timeout: 10000 });
    const pvTitle = await mem.locator('#shTitle').innerText();
    await mem.click('#shExit'); await mem.waitForSelector('#tmPreview');
    log('T7p 사전 공개 → 구성원 의견(날짜·치프에게만)·이의 없음 → 치프 현황', /초안/.test(pv1.my) && !pv1.pub && /3일/.test(pv2.day) && pv2.priv && pv2.ack.me && pv2.ack.count === 1 && pv3.n === 2 && pv3.names.includes('이레지') && /사전 공개 중: 버전/.test(pv3.next) && !pv3.priv && /확정 전 초안/.test(pvTitle),
      JSON.stringify({ pv1, pv2, pv3, pvTitle }));
    await tm(chief, 'publish'); if (await chief.locator('#askDialog[open]').count()) await answer(chief);
    if (await chief.locator('#askDialog[open]').count()) await answer(chief);
    await settle(chief);
    const sched = await chief.evaluate(() => team.sched);
    await tm(mem, 'reload'); await mem.waitForSelector('#teamBody [data-tm="view-sched"]');
    // 구성원 화면의 [내 당직]: 확정본에서 내 근무일만
    const my = await mem.evaluate(() => ({ h: (document.querySelector('.tm-my-h') || {}).textContent || '', days: [...document.querySelectorAll('.tm-my-day b')].map(b => +b.textContent) }));
    await tm(mem, 'view-sched'); await mem.waitForSelector('body.shared-mode', { timeout: 10000 });
    const t7 = await mem.evaluate(() => ({ hl: state.shHl, name: state.shared.cfg.people[state.shHl] && state.shared.cfg.people[state.shHl].name, team: getComputedStyle(document.querySelector('#teamCard')).display }));
    const memDuty = await mem.evaluate(() => { const i = state.shHl, R = state.shared; return R.duty.map((d, k) => (k > 0 && (Array.isArray(d) ? d.includes(i) : d === i)) ? k : 0).filter(Boolean); });
    log('T7 생성 → 확정·공개 → 구성원 보기(내 이름 강조, 휴무일 배정 없음)', sched && sched.published && sched.version === 2 && !sched.preview && !(await mem.locator('#tmPreview [data-tm="cmt-add"]').count()) && t7.name === '이레지' && t7.team === 'none' && !memDuty.includes(3), JSON.stringify({ t7, memDuty }));
    // T7b 공유받은 당직표 [🔗 링크 복사] → 주소의 #s=… 그대로, 공유 화면으로 다시 열림
    await mem.evaluate(() => { window.__cp = ''; navigator.clipboard.writeText = v => { window.__cp = v; return Promise.resolve(); }; });
    await mem.click('#shCopy'); await mem.waitForFunction(() => window.__cp, null, { timeout: 5000 });
    const cp = await mem.evaluate(() => ({ url: window.__cp, hash: location.hash, base: location.origin + location.pathname }));
    log('T7b 공유받은 당직표 링크 복사', cp.url === cp.base + cp.hash && cp.hash === '#s=' + sched.share, cp.url.slice(0, 80));
    log('T7c 반영 뒤 근무자 탭 · 생성하면 당직표 탭 · 구성원 [내 당직]', afterApply === 'people' && genTab === 'sched' && JSON.stringify(my.days) === JSON.stringify(memDuty) && my.h.includes(String(memDuty.length)), JSON.stringify({ afterApply, genTab, my }));
    await mem.click('#shExit'); await mem.waitForSelector('#tmOpenReq');

    // T7d 신청 받는 달이 여러 개면 달마다 큰 버튼 · 누르면 그 달 신청 창 · 중복 정보 없음
    const pid0 = await mem.evaluate(() => team.periodId);
    const opened = await chief.evaluate(async () => { const out = []; for (const [y, m] of [[2031, 3], [2031, 4]]){
      const r = await fetch(`/api/orgs/${team.orgId}/periods`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year: y, month: m, deadline: `${y}-${m - 1}-5` }) }); out.push((await r.json()).id); } return out; });
    await tm(mem, 'reload'); await mem.waitForSelector('#teamBody .tm-open .tm-big:nth-child(2)');
    const t7d = await mem.evaluate(() => ({ n: document.querySelectorAll('#teamBody .tm-open .tm-big').length,
      lab: [...document.querySelectorAll('#teamBody .tm-open .tm-big small')].map(e => e.textContent),
      chips: [...document.querySelectorAll('#teamBody .tm-periods .tm-chip')].map(e => e.textContent), boards: document.querySelectorAll('#teamBody .tm-board').length }));
    await mem.screenshot({ path: process.env.E2E_SHOT || path.join(os.tmpdir(), 'tm-open.png'), clip: { x: 0, y: 60, width: 1280, height: 520 } });
    await mem.click(`#teamBody .tm-open [data-id="${opened[1]}"]`); await mem.waitForSelector('#tmDlg[open] .tm-guide');
    const dlgH = await mem.locator('#tmDlg h3').innerText();
    await tm(mem, 'close-req'); await settle(mem);
    await chief.evaluate(async () => { await teamRefresh(); });
    const chiefBoards = await chief.evaluate(() => ({ boards: document.querySelectorAll('#teamBody .tm-board').length, dl: !!document.querySelector('#teamBody .tm-chief [data-tm="deadline"]') }));
    log('T7d 신청 받는 달마다 큰 버튼 · 그 달 신청 창 · 중복 제거', t7d.n === 2 && t7d.lab.every(x => /2031-0[23]-05/.test(x)) && t7d.chips.length === 1 && t7d.boards === 1 && /2031/.test(dlgH) && /4/.test(dlgH) && chiefBoards.boards === 0 && chiefBoards.dl,
      JSON.stringify({ t7d, dlgH, chiefBoards }));
    await mem.evaluate(async id => { team.periodId = id; await teamLoadPeriod(); renderTeam(); }, pid0);

    // T8
    const wrong = await chief.evaluate(async () => { const R = state.result; const keep = R.cfg.month; R.cfg.month = keep === 12 ? 1 : keep + 1;
      const r = await fetch(`/api/orgs/${team.orgId}/periods/${team.periodId}/schedule`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ share: encodeShare(R), publish: false }) });
      R.cfg.month = keep; return { s: r.status, j: await r.json() }; });
    // 공개 후 기간은 published 상태 → 구성원 제출 불가
    const late = await mem.evaluate(async () => { const r = await fetch(`/api/orgs/${team.orgId}/periods/${team.periodId}/requests/me`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ off: [1], want: [] }) }); return { s: r.status, j: await r.json() }; });
    log('T8 다른 달 결과 거절 · 공개 뒤 제출 불가', wrong.s === 400 && wrong.j.code === 'month' && wrong.j.params && late.s === 400 && late.j.code === 'closed' && !(await mem.locator('#tmDlg[open] #tmNote').count()), JSON.stringify({ wrong: wrong.j.msg, late: late.j.code }));

    // T9 영어
    await mem.selectOption('#langSelect', 'en'); await settle(mem);
    const jaTxt = await mem.evaluate(() => (document.querySelectorAll('#teamCard .tm-cm-b').forEach(e => { e.style.display = 'none'; }), document.querySelector('#teamCard').innerText) + ' ' + [...document.querySelectorAll('#teamCard [title],#teamCard [placeholder],#btnTeam')].map(e => (e.title || '') + (e.placeholder || '') + e.textContent).join(' '));
    const hangul = (jaTxt.match(/[가-힣]+/g) || []).filter(w => !/이레지|테스트병원|내과|김치프|학회/.test(w));
    await mem.evaluate(() => { document.querySelector('#teamBody .tm-acct').open = true; });   // 소속 나가기는 [계정·기타] 안
    await tm(mem, 'leave'); await answer(mem);   // 구성원은 나갈 수 있음
    await settle(mem);
    log('T9 영어: 팀 영역 한글 없음 · 구성원 나가기', hangul.length === 0 && !(await mem.evaluate(() => team.me.orgs.length)), hangul.join(','));

    // T9b 초대 코드(소문자·'-' 섞어 입력) + 명단 이름 → 승인 없이 바로 구성원
    const code4 = await chief.evaluate(() => team.org.inviteCode);
    await tm(mem, 'join'); await answer(mem, code4.slice(0, 2).toLowerCase() + '-' + code4.slice(2)); await answer(mem, '이레지'); await answer(mem, ''); await settle(mem);
    const rejoin = await mem.evaluate(() => (team.me.orgs || []).map(o => o.status + ':' + o.role).join(','));
    log('T9b 초대 코드 + 명단 이름 → 바로 가입', /^[A-Z]{2}[0-9]{2}$/.test(code4) && rejoin === 'active:member', JSON.stringify({ code4, rejoin }));
    await mem.evaluate(() => { document.querySelector('#teamBody .tm-acct').open = true; }); await tm(mem, 'leave'); await answer(mem); await settle(mem);   // T10을 위해 다시 나감

    // T10 유일한 치프 탈퇴 보호 → (구성원이 나갔으니 혼자) 탈퇴 가능
    await chief.selectOption('#langSelect', 'en'); await settle(chief);
    const lastChief = await chief.evaluate(async () => {
      // 구성원을 다시 들이기 위해 초대 → 가입 → 승인 없이 대기 상태는 '혼자' 판정에서 제외되므로 직접 오류 문구만 확인
      return typeof tServer === 'function' ? tServer({ error: "'X'의 유일한 치프입니다. 다른 구성원을 치프로 지정한 뒤 탈퇴하십시오.", msg: "'{org}'의 유일한 치프입니다. 다른 구성원을 치프로 지정한 뒤 탈퇴하십시오.", params: { org: 'X' } }) : '';
    });
    await chief.click('#teamBody .tm-acct > summary'); await tm(chief, 'delete-me'); await answer(chief, 'Delete'); await settle(chief);
    await chief.waitForSelector('#teamBody .tm-kakao');
    const left = await chief.evaluate(() => state.people.length);
    log('T10 오류 문구 번역 · 탈퇴 후 로그인 화면 · 브라우저 명단 유지', /only chief of 'X'/.test(lastChief) && left > 0, lastChief);

    for (const [n, p] of [['chief', chief], ['member', mem]]) log('E ' + n + ' JS 오류 없음', p.errs.length === 0, p.errs.slice(0, 3).join(' | '));
  } catch(e){
    log('X 예외', false, e.stack.split('\n').slice(0, 3).join(' ') + ' BODY ' + (await mem.locator('#teamBody').innerText().catch(()=>'')).slice(0, 300).replace(/\n/g, ' ') + ' DLG ' + (await mem.locator('#tmDlg[open]').count()) + ' ERRS ' + chief.errs.concat(mem.errs).slice(0, 4).join(' / '));
    console.log(srvLog.slice(-2000));
  }
  await b.close(); srv.kill(); fs.rmSync(dataDir, { recursive: true, force: true });
  const f = results.filter(r => !r.ok).length;
  console.log(`\n총 ${results.length}건 · 통과 ${results.length - f} · 실패 ${f}`);
  process.exit(f ? 1 : 0);
})();
