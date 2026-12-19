/*
 * 인터페이스 오류 탐색 테스트 (Playwright, Chromium)
 * 실행: npx playwright install chromium   (최초 1회)
 *       node tests/ui-qa.js [index.html 경로]
 * 36개 범주(A~Z, AA~AJ) 227개 항목: 특수문자·XSS, 생성 중 프로필 전환, 실행 취소 범위, JSON 복원 검증,
 * 숫자 경계값, 극단적 명단, 날짜 팝오버, 연타·중단, Worker 차단 환경, 수동 교체, 프로필 이름,
 * 저장 전 입력 보존, 대규모 명단, 모바일 배치, 키보드 조작, 출력, 공휴일 입력, 손상된 저장값, 이전 결과 조작,
 * 기간 입력(~와 -의 변형, 날짜 형식 기간, 열린 기간 -5·20-), 실행 요약(소요 시간·개선 기록),
 * 다국어(W: en·ja·zh·fr·es 각각 화면·툴팁·팝오버·대화상자·출력·CSV에 한글이 남지 않는지, 한국어 복원,
 *   결과 표시 중 재전환, 새로 고침 후 유지, 360px 가로 넘침, 12月25日 형식 해석),
 * v1.15(X: 내장 공휴일은 한국어에서만, 목표 미달 원인·개선 목록, 통계 기대·차이 툴팁),
 * v1.16(Y: 최하단 사용법 영상 링크와 재생 레이어 열기·언어 전환·닫으면 정지),
 * v1.17(Z: 첫 방문 안내 띠의 표시·종료 조건과 유지, 샘플 체험, 기존 사용자 미표시, 머리글 ? 버튼, 번역),
 * v1.19(AA: 이름 끌어 놓기 맞바꾸기·실행 취소, 규칙 위반 빨간 테두리와 이유·[무시], 언어 전환, ✎ 교체 위반 표시),
 * v1.20(AB: 상위 3개 안 원본 보존, 카드를 누르면 처음 안으로 되돌림·실행 취소, 다른 안 선택),
 * v1.20.1(AC: 끌기 시작 시 그 사람 강조, Esc 취소, 출력 옵션 기본값과 기본 출력물),
 * v1.20.2(AD: 실행 그래프의 미배정 안 빨간 속빈 점·하락 점선·설명, 번역),
 * v1.21(AE: QR 공유 링크, 출력물 QR 옵션, 공유받은 보기 전용 화면·강조·저장 데이터 불변·번역·닫기, 깨진 링크),
 * v1.23(AF: 익명 사용 통계 — https에서만 로드, 기능 이름만 전송, 이름 미포함, 공유 링크는 ?shared, file:// 미요청, 번역),
 * v1.24(AG: 캘린더 파일(.ics) — 일정 수·종일·형식·제목·이스케이프, 한 사람·백업 선택, 번역, 공유받은 화면의 기본 선택),
 * v1.25(AH: 하루 여러 명 — 설정·저장, 슬롯 레벨·중복·백업 규칙, 기대 근무수, 통계 열, 교체 경고, CSV·캘린더·QR v2·출력, 사전 점검, 초기화),
 * v1.26(AI: 미국 연방 공휴일·대체 휴일, Letter 용지, ACGME 근무시간 점검·뉴욕주 405, 한국 사용자 기본값 유지),
 * v1.36(AL: 여러 달 공정성 — 기록 저장, 다음 달 보정, 끄기, 새로 고침 유지, 기록 삭제),
 * v1.27(AJ: 검색 노출 — ?lang= 주소, canonical·hreflang·언어별 제목, 구조화 데이터, 앱 소개). 첫 실행은 브라우저 언어를 감지해 저장하고, 이후에는 저장된 언어를 씁니다.
 * 각 항목은 JS 예외·콘솔 오류·브라우저 기본 대화상자 발생도 함께 실패로 기록합니다.
 */

const {chromium}=require('playwright');
const path=require('path');
const FILE='file://'+path.resolve(process.argv[2]||path.join(__dirname,'..','index.html'));
const results=[]; const log=(id,ok,msg)=>{results.push({id,ok,msg});console.log((ok?'PASS':'FAIL')+' '+id+' — '+msg);};
async function fresh(b,opt={}){
  // 브라우저 언어: 기본 ko-KR (첫 실행 언어 감지 때문에 한국어 화면 테스트가 한국어로 시작하도록)
  const ctx=await b.newContext({viewport:opt.vp||{width:1280,height:900},acceptDownloads:true,locale:opt.locale||'ko-KR'});
  const p=await ctx.newPage(); p.errs=[];
  p.on('pageerror',e=>p.errs.push('pageerror: '+e.message));
  p.on('console',m=>{if(m.type()==='error')p.errs.push('console: '+m.text())});
  p.on('dialog',d=>{p.errs.push('native dialog: '+d.message());d.dismiss();});
  if(opt.init) await p.addInitScript(opt.init);
  await p.goto(FILE);
  // v1.30: 기존 검사는 '한 화면에 모두 보기 + 표(빠른 입력)'에서 돌립니다(opt.ui==='new'면 기본 탭 화면). 탭 화면 검사는 AK 묶음.
  if(opt.ui!=='new') await classic(p);
  return p;
}
// 화면 선택을 예전 방식으로 바꾸고 저장(새로 고침 뒤에도 유지). 시작 스크립트에서 localStorage를 건드리면 file:// 새로 고침 때 저장값을 놓칠 수 있어 화면이 뜬 뒤에 바꿉니다.
const classic=p=>p.evaluate(()=>{UI.layout='all';UI.roster='table';uiSave();applyLayout();updateShell();});
// 슬라이더 값 설정: 브라우저가 격자(min+k×step)에 맞춰 보정하므로 아무 값이나 넣어도 됩니다.
const setRange=(p,sel,v)=>p.evaluate(([sel,v])=>{const el=document.querySelector(sel);el.value=String(v);el.dispatchEvent(new Event('input'));},[sel,v]);
const closeDiag=async p=>{ if(await p.$('#diagDialog[open]')) await p.click('#diagClose'); };
async function gen(p){ /* 시도 횟수는 자동(목표 이상 5안 또는 최대 50,000회) */
  await p.click('#btnGenerate'); await p.waitForFunction(()=>!document.querySelector('#btnGenerate').disabled,null,{timeout:60000}); await p.waitForTimeout(150); await closeDiag(p); }
const setPeople=(p,people)=>p.evaluate(ps=>{state.people=ps.map(x=>Object.assign(blankPerson(),x));renderRoster();scheduleSave();},people);
const errsOK=(p,id)=>{ if(p.errs.length) log(id+' 오류없음',false,p.errs.join(' | ')); };

(async()=>{const b=await chromium.launch();

// A. XSS·특수문자 이름
{const p=await fresh(b); await p.click('#btnSample');
 await p.fill('#roster input[data-i="0"][data-f="name"]','<img src=x onerror="window.__x=1">"\'&');
 await p.fill('#roster input[data-i="1"][data-f="name"]','김,"쉼표"');
 await p.waitForTimeout(500); await gen(p);
 await p.click('#cal [data-pid="0"]').catch(()=>{});
 const x=await p.evaluate(()=>window.__x); log('A1 이름 XSS',!x,x?'스크립트 실행됨':'이스케이프 정상');
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#btnCSV')]); const csv=require('fs').readFileSync(await dl.path(),'utf8');
 log('A2 CSV 따옴표·쉼표',csv.includes('"김,""쉼표"""'),'CSV 인용 처리');
 await p.click('#btnProfileSaveAs'); await p.fill('#askInput','<b>프"로\'필</b>'); await p.click('#askYes'); await p.waitForTimeout(200);
 log('A3 프로필명 특수문자',(await p.$eval('#profileSelect',s=>s.value))==='<b>프"로\'필</b>','선택값 유지');
 errsOK(p,'A'); await p.context().close();}

// B. 생성 중 프로필 전환
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(500);
 await p.click('#btnProfileSaveAs'); await p.fill('#askInput','두번째'); await p.click('#askYes'); await p.waitForTimeout(200);
 await setPeople(p,Array.from({length:40},(_,i)=>({name:'사람'+i,level:1+i%4}))); await setRange(p,'#minDFI','100'); await p.waitForTimeout(500);
 await p.click('#btnGenerate'); await p.waitForTimeout(80);
 await p.click('#btnProfileNew'); await p.fill('#askInput','빈프로필'); await p.click('#askYes');
 await p.waitForTimeout(3500);
 const shown=await p.evaluate(()=>!document.querySelector('#results').classList.contains('hidden'));
 log('B1 생성 중 새 프로필 → 이전 결과 표시 안 됨',!shown,shown?'이전 프로필 결과가 새 프로필 화면에 나타남':'정상');
 log('B2 생성 버튼 복구',!(await p.$eval('#btnGenerate',b=>b.disabled)),'');
 errsOK(p,'B'); await p.context().close();}

// C. 근무자 삭제 → 프로필 전환 → 실행 취소
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(500);
 await p.click('#btnProfileNew'); await p.fill('#askInput','P2'); await p.click('#askYes'); await p.waitForTimeout(200);
 await p.click('#btnAddRow'); await p.fill('#roster input[data-i="0"][data-f="name"]','P2사람'); await p.waitForTimeout(500);
 await p.selectOption('#profileSelect','기본'); await p.waitForTimeout(200);
 await p.click('.ops-desk [data-op="del"][data-i="0"]'); 
 await p.selectOption('#profileSelect','P2'); await p.waitForTimeout(200);
 const vis=await p.isVisible('#undoBar'); if(vis) await p.click('#undoBtn'); await p.waitForTimeout(500);
 const names=await p.evaluate(()=>state.people.map(x=>x.name));
 log('C1 삭제 취소가 다른 프로필에 섞이지 않음',!names.includes('James'),'P2 명단: '+names.join(','));
 errsOK(p,'C'); await p.context().close();}

// D. 잘못된 JSON 복원
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(500);
 const fs=require('fs'); const cases={
  'D1 JSON 아님':'not json',
  'D2 people에 null':JSON.stringify({settings:{year:2026,month:12},people:[null,{name:'가'}]}),
  'D3 문자열 레벨·숫자 희망일':JSON.stringify({settings:{year:2026,month:12,restW:'2'},people:[{name:'나',level:'2',wish:5,weight:'abc',max:'x'}]}),
  'D4 settings 없음':JSON.stringify({people:[]}),
 };
 for(const [id,txt] of Object.entries(cases)){
  const f=require('os').tmpdir()+'/dutyqa.json'; fs.writeFileSync(f,txt); const before=await p.evaluate(()=>JSON.stringify(serialize()));
  p.errs=[]; await p.setInputFiles('#fileJSON',f); await p.waitForTimeout(300); if(await p.isVisible('#askDialog')) await p.click('#askYes'); await p.waitForTimeout(100); const err=await p.isVisible('#diagDialog'); await closeDiag(p);
  const after=await p.evaluate(()=>JSON.stringify(serialize()));
  if(id==='D1 JSON 아님'||id==='D4 settings 없음') log(id,err&&before===after,err?(before===after?'거부·상태 유지':'거부됐지만 상태 일부 변경'):'오류 안내 없음');
  else { const ok=!p.errs.length; log(id,ok,ok?(err?'거부됨':'복원됨'):p.errs.join('|'));
    if(!err){ await gen(p); log(id+' 복원 후 생성',!p.errs.length,p.errs.join('|')||'정상'); } }
 }
 // D5 같은 이름 프로필 덮어쓰기
 await p.click('#btnProfileSaveAs'); await p.fill('#askInput','보존'); await p.click('#askYes'); await p.waitForTimeout(200);
 const keep=await p.evaluate(()=>state.people.length);
 await p.click('#btnProfileNew'); await p.fill('#askInput','작업'); await p.click('#askYes'); await p.waitForTimeout(200);
 fs.writeFileSync(require('os').tmpdir()+'/dutyqa.json',JSON.stringify({profile:'보존',settings:{year:2026,month:12},people:[]}));
 await p.setInputFiles('#fileJSON',require('os').tmpdir()+'/dutyqa.json'); await p.waitForTimeout(300);
 if(await p.isVisible('#askDialog')) await p.click('#askNo');
 const st=await p.evaluate(()=>Store.load('보존').p.length);
 log('D5 백업 복원이 같은 이름 프로필을 묻지 않고 덮어쓰지 않음',st===keep,`보존 프로필 인원 ${keep}→${st}`);
 errsOK(p,'D'); await p.context().close();}

// E. 숫자 입력 경계값
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300);
 // E1. 시도 횟수 자동: 낮은 목표는 최소 500회에서 멈추고(목표 이상 5안 확보), 도달 불가 목표는 최대 50,000회
 for(const [v,expStop] of [['50','target'],['60','target'],['100','max']]){ p.errs=[]; await setRange(p,'#minDFI',v);
   await p.click('#btnGenerate'); await p.waitForFunction(()=>!document.querySelector('#btnGenerate').disabled,null,{timeout:60000}); await closeDiag(p);
   const r=await p.evaluate(()=>state.run), t=await p.textContent('#progText');
   const ok=!p.errs.length&&r.stop===expStop&&(expStop==='max'?r.attempts===50000:r.hits>=5&&r.attempts===500);
   log('E1 목표 '+v+' → '+expStop,ok,`${r.attempts}회 · ${r.stop} · 목표 이상 ${r.hits}안 · `+t.slice(0,40)); }
 log('E5 시뮬레이션 횟수 설정 없음',!(await p.$('#maxAttempts')),'');
 // 슬라이더 격자 보정: 목표 DFI 50~100(5 단위)
 const snap=await p.evaluate(()=>[snapSetting('minDFI',82),snapSetting('minDFI',0),snapSetting('minDFI',''),snapSetting('minDFI',120)]);
 log('E4 목표 DFI 격자 보정',JSON.stringify(snap)==='[80,50,75,100]',JSON.stringify(snap));
 await p.evaluate(()=>{const el=document.querySelector('#minDFI');el.value='';el.dispatchEvent(new Event('input'));}); await gen(p);
 log('E2 목표 DFI 빈칸',!p.errs.length,await p.textContent('#dfiMeta'));
 await p.fill('#roster input[data-i="0"][data-f="weight"]','0'); await p.fill('#roster input[data-i="1"][data-f="weight"]','-3');
 await p.fill('#roster input[data-i="2"][data-f="max"]','-1'); await p.fill('#roster input[data-i="3"][data-f="max"]','2.7'); await p.waitForTimeout(500);
 await gen(p); log('E3 가중치 0·음수, 한도 음수·소수',!p.errs.length,p.errs.join('|')||'정상');
 errsOK(p,'E'); await p.context().close();}

// F. 극단적 명단
{const p=await fresh(b); const cases={
  'F1 전원 레벨4':[{name:'a',level:4},{name:'b',level:4}],
  'F2 1명 레벨1':[{name:'혼자',level:1}],
  'F3 1명 한도0':[{name:'영',level:2,max:'0'}],
  'F4 레벨3 전원 기피':[{name:'초보',level:4},{name:'일반',level:3,avoid:'1~31'},{name:'숙련',level:2}],
  'F5 모든 요일 제외':[{name:'x',level:2,exDow:[1,1,1,1,1,1,1]},{name:'y',level:1}],
  'F6 희망일=기피일, 범위 밖 날짜':[{name:'z',level:1,wish:'1, 40, 0, 5~3',avoid:'1'},{name:'w',level:2}],
 };
 for(const [id,ps] of Object.entries(cases)){ p.errs=[]; await setPeople(p,ps); await p.waitForTimeout(500);
  const pc=await p.textContent('#precheck'); await gen(p);
  const ok=!p.errs.length; log(id,ok,(ok?'':p.errs.join('|')+' ')+'점검: '+pc.replace(/\s+/g,' ').slice(0,70)); }
 errsOK(p,'F'); await p.context().close();}

// G. 달력 팝오버 열린 채 연월 변경 / 행 재정렬
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300);
 await p.click('[data-dp="0"]'); const opts=await p.$$eval('#ym option',o=>o.map(x=>x.value));
 // 31일까지 있는 달을 고름 (목록은 오늘 날짜에 따라 바뀜)
 const m31=opts.filter(v=>{const [y,m]=v.split('-').map(Number);return new Date(y,m,0).getDate()===31;}).pop();
 await p.selectOption('#ym',m31); await p.waitForTimeout(200);
 const open=await p.isVisible('#dp'); log('G1 연월 변경 시 팝오버 닫힘',!open,open?'이전 달 기준 팝오버가 남음':'정상');
 await p.click('[data-dp="1"]'); await p.click('#dp [data-dd="31"]').catch(e=>p.errs.push(e.message));
 log('G2 30일 달→31일 달 클릭',!p.errs.length,'');
 errsOK(p,'G'); await p.context().close();}

// H. 생성 버튼 연타 / 중단 후 재생성
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300);
 await setPeople(p,Array.from({length:40},(_,i)=>({name:'사람'+i,level:1+i%4}))); await setRange(p,'#minDFI','100'); await p.waitForTimeout(500);
 await p.click('#btnGenerate'); await p.click('#btnGenerate',{force:true,timeout:500}).catch(()=>{});
 await p.click('#btnCancel'); await p.waitForTimeout(200);
 log('H1 중단',(await p.textContent('#progText')).includes('중단'),await p.textContent('#progText'));
 await gen(p); log('H2 중단 후 재생성',/완료/.test(await p.textContent('#progText')),'');
 errsOK(p,'H'); await p.context().close();}

// I. Worker 차단 환경(대체 실행) + 중단
{const p=await fresh(b,{init:()=>{window.Worker=undefined;}}); await setPeople(p,Array.from({length:40},(_,i)=>({name:'사람'+i,level:1+i%4})));
 await gen(p); log('I1 Worker 없이 생성',/완료/.test(await p.textContent('#progText')),await p.textContent('#engineMode'));
 await setRange(p,'#minDFI','100'); await p.click('#btnGenerate'); await p.waitForTimeout(100); await p.click('#btnCancel',{timeout:3000}); await p.waitForTimeout(300);
 log('I2 대체 실행 중단',(await p.textContent('#progText')).includes('중단')&&!(await p.$eval('#btnGenerate',b=>b.disabled)),await p.textContent('#progText'));
 errsOK(p,'I'); await p.context().close();}

// J. 수동 교체·실행 취소·안 전환
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 const t0=await p.textContent('#dfiTotal');
 await p.click('#cal [data-edit="5"]'); await p.selectOption('#editDuty','-1'); await p.click('#editApply');
 const un=await p.$$eval('#cal .cell.unfilled',a=>a.length); await p.click('[data-cand="1"] .cand-rank');
 await p.click('#undoBtn').catch(()=>{}); await p.click('[data-cand="0"] .cand-rank'); 
 log('J1 미배정으로 교체 후 다른 안에서 취소',(await p.textContent('#dfiTotal'))===t0&&un===1,`DFI ${t0}→${await p.textContent('#dfiTotal')}`);
 // 레벨4로 교체 + 백업 없음
 const l4=await p.evaluate(()=>state.result.cfg.people.findIndex(x=>x.level===4));
 await p.click('#cal [data-edit="10"]'); await p.selectOption('#editDuty',String(l4)); await p.selectOption('#editAssist','-1');
 const w=await p.textContent('#editWarn'); await p.click('#editApply');
 log('J2 레벨4 백업 없음 경고',w.includes('백업이 필요'),w.slice(0,40));
 await p.keyboard.press('Escape');
 errsOK(p,'J'); await p.context().close();}

// K. 프로필 이름 변경 경계
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(500);
 await p.click('#btnProfileRename'); await p.click('#askYes'); await p.waitForTimeout(200);
 const toast=await p.textContent('#toast'); log('K1 같은 이름으로 변경',!toast.includes('이미 있습니다'),'안내: '+toast);
 await p.click('#btnProfileDelete'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
 log('K2 삭제 확인창 Esc → 삭제 안 됨',(await p.evaluate(()=>Store.list())).includes('기본'),'');
 await p.click('#btnProfileNew'); await p.fill('#askInput','   '); await p.click('#askYes'); await p.waitForTimeout(100);
 log('K3 공백 이름 거부',!(await p.evaluate(()=>Store.list())).includes(''),await p.textContent('#toast'));
 errsOK(p,'K'); await p.context().close();}

// L. 첫 실행: 입력 직후(400ms 안) 프로필 전환 시 입력 유실
{const p=await fresh(b); await p.evaluate(()=>{Store.save('기존',{v:1,s:defaultSettings(),p:[]});refreshProfileUI();});
 await p.evaluate(()=>{state.profile='';refreshProfileUI();});
 await p.click('#btnAddRow'); await p.fill('#roster input[data-i="0"][data-f="name"]','방금입력');
 await p.selectOption('#profileSelect','기존'); await p.waitForTimeout(600);
 const saved=JSON.stringify(await p.evaluate(()=>Store.list().map(n=>[n,(Store.load(n)||{p:[]}).p.map(x=>x[0])])));
 log('L1 저장 전 입력이 전환 시 보존',saved.includes('방금입력'),saved);
 errsOK(p,'L'); await p.context().close();}

// M. 대규모 명단 성능
{const p=await fresh(b); const ps=Array.from({length:40},(_,i)=>({name:'사람'+i,level:1+i%4,wish:String(1+i%28),avoid:String(2+i%27)}));
 await setPeople(p,ps); const t=Date.now(); await gen(p); const ms=Date.now()-t;
 const t2=Date.now(); await p.click('#cal [data-pid]'); const hl=Date.now()-t2;
 log('M1 40명 생성(최대 50,000회·5초 제한)',!p.errs.length&&ms<30000,`${ms}ms, 강조 반응 ${hl}ms`);
 errsOK(p,'M'); await p.context().close();}

// N. 모바일: 팝오버·카드·결과
{const p=await fresh(b,{vp:{width:360,height:740}}); await p.click('#btnSample'); await p.waitForTimeout(300);
 await p.click('[data-dp="11"] >> visible=true'); const r=await p.$eval('#dp',e=>{const b=e.getBoundingClientRect();return [b.left,b.right,b.top,b.bottom,innerWidth,innerHeight]});
 log('N1 팝오버 화면 안',r[0]>=0&&r[1]<=r[4]&&r[2]>=0&&r[3]<=r[5],r.map(Math.round).join(','));
 await p.keyboard.press('Escape'); await gen(p);
 const ov=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth); log('N2 가로 넘침 없음',ov<=0,'초과 '+ov+'px');
 errsOK(p,'N'); await p.context().close();}

// O. 키보드 전용 조작
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 await p.focus('[data-cand="2"]'); await p.keyboard.press(' '); await p.waitForTimeout(100);
 log('O1 Space로 안 선택',(await p.textContent('#selTag'))==='3안','');
 await p.focus('#cal .duty-name'); await p.keyboard.press('Enter'); log('O2 Enter로 강조',await p.isVisible('#hlInfo'),'');
 await p.focus('#cal [data-edit="3"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(100); const o=await p.isVisible('#editDialog');
 await p.keyboard.press('Escape'); await p.waitForTimeout(100); log('O3 Enter로 교체창 열고 Esc로 닫기',o&&!(await p.isVisible('#editDialog')),'');
 errsOK(p,'O'); await p.context().close();}

// P. 출력·인쇄용 파일
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 await p.click('#cal [data-pid]'); await p.click('#btnPrint'); await p.waitForTimeout(800);
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#btnPrintFile')]);
 const html=require('fs').readFileSync(await dl.path(),'utf8');
 const q=await b.newPage(); await q.setContent(html); const z=await q.evaluate(()=>{fitSheet();return getComputedStyle(document.querySelector('.sheet')).zoom});
 log('P1 출력·인쇄용 파일',!p.errs.length&&html.includes('당직표'),'zoom '+z); await q.close();
 // 결과 낡음 상태에서 출력 → 확인창
 await p.fill('#roster input[data-i="0"][data-f="weight"]','2'); await p.waitForTimeout(600); await p.click('#btnCSV');
 const asked=await p.isVisible('#askDialog'); if(asked) await p.click('#askNo');
 log('P2 낡은 결과 출력 시 확인',asked,'');
 errsOK(p,'P'); await p.context().close();}

// Q. 공휴일 입력 이상값
{const p=await fresh(b); for(const v of ['abc','0, 32','1~40','12월 25일, 2026-12-31, 12/24','~,,,-']){ p.errs=[];
  await p.fill('#holidays',v); await p.waitForTimeout(450); log('Q "'+v+'"',!p.errs.length,(await p.textContent('#ph-holidays'))||'(빈 안내)'); }
 errsOK(p,'Q'); await p.context().close();}

// R. 저장값 손상(구버전·이상 프로필)
{const p=await fresh(b,{init:()=>{try{localStorage.setItem('dfiDuty:list','["손상"]');localStorage.setItem('dfiDuty:last','손상');
   localStorage.setItem('dfiDuty:p:손상',JSON.stringify({v:1,s:{year:2026,month:13,restW:'x',maxAttempts:null},p:[['a',null,null,null,7,null,999,'q',null]]}));}catch(e){}}});
 await p.waitForTimeout(300); log('R1 손상된 프로필 불러오기',!p.errs.length,p.errs.join('|')||'정상');
 await gen(p); log('R2 손상 프로필로 생성',!p.errs.length,(await p.textContent('#progText')).slice(0,40));
 await p.context().close();}

// S. 결과 강조 후 재생성 / 명단 축소 후 이전 결과 강조
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 const last=await p.evaluate(()=>state.result.cfg.people.length-1);
 await p.evaluate(i=>setHighlight(i),last);
 await p.evaluate(()=>{state.people.splice(0,6);renderRoster();scheduleSave();}); await p.waitForTimeout(600);
 await p.click('#cal [data-pid]'); await p.click('#btnCSV'); if(await p.isVisible('#askDialog')) await p.click('#askYes');
 log('S1 명단 축소 후 이전 결과 조작',!p.errs.length,p.errs.join('|')||'정상');
 errsOK(p,'S'); await p.context().close();}

// T. 기간 입력: ~와 -의 변형, 날짜 형식으로 쓴 기간
{const p=await fresh(b); const exp={'20~22':'20~22','20-22':'20~22','20 - 22':'20~22','20일-22일':'20~22','20～22':'20~22','20〜22':'20~22','20−22':'20~22','20–22':'20~22','20—22':'20~22',
  '12/20-12/22':'20~22','12.20~12.22':'20~22','12월 20일-22일':'20~22','2026-12-20~2026-12-22':'20~22','2026-12-25':'25','12/25':'25','22-20':'','-5':'1~5','20-':'20~31','~5':'1~5','-5, 25-':'1~5, 25~31','-':'','-40':'','0-':''};
 for(const [inp,want] of Object.entries(exp)){ const got=await p.evaluate(v=>fmtDays(parseDays(v,31).days),inp); log('T "'+inp+'"',got===want,'→ '+(got||'(오류 표시)')); }
 for(const [N,w] of [[30,'20~30'],[28,'20~28']]){ const g=await p.evaluate(N=>fmtDays(parseDays('20-',N).days),N); log('T "20-" '+N+'일 달',g===w,'→ '+g); }
 // 말일 초과 보정: 끝 날짜만 말일로 맞추고, 31 초과·시작일 초과는 오류
 for(const [inp,N,w] of [['15-31',28,'15~28'],['15-31',29,'15~29'],['25~31',30,'25~30'],['15-31',31,'15~31'],['29-31',28,''],['1-40',31,''],['1-32',30,'']]){
   const g=await p.evaluate(([v,N])=>fmtDays(parseDays(v,N).days),[inp,N]); log('T "'+inp+'" '+N+'일 달',g===w,'→ '+(g||'(오류 표시)')); }
 errsOK(p,'T'); await p.context().close();}

// U. 실행 요약: 소요 시간, 마지막 개선 시점, 그래프·표
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 const info=await p.evaluate(()=>({run:state.run, best:state.cands[0].attempt, ticks:[...document.querySelectorAll('#runSvg text.ax')].map(t=>t.textContent), rows:document.querySelectorAll('.run-table tbody tr').length}));
 const H=info.run.hist, last=H[H.length-1];
 log('U1 실행 요약 표시',await p.isVisible('#runSum')&&/초/.test(await p.textContent('#progText')),(await p.textContent('#progText')).slice(0,40));
 log('U2 마지막 개선 = 1안 발견 시도',last.a===info.best,`마지막 개선 ${last.a} · 1안 ${info.best}`);
 log('U3 개선 기록 오름차순·첫 기록 1번째',H[0].a===1&&H.every((h,i)=>!i||h.a>H[i-1].a),H.map(h=>h.a).join(','));
 log('U4 표 행 수 = 기록 수',info.rows===H.length,info.rows+'행');
 log('U5 로그 눈금',info.ticks.includes('1')&&info.ticks.includes(info.run.attempts.toLocaleString()),info.ticks.join(' '));
 // 통계표 행의 숫자 칸을 눌러도 강조, 다시 누르면 해제
 await p.click('#stats tbody tr:nth-child(3) td:nth-child(9)'); const hl3=await p.evaluate(()=>[state.hl,document.querySelector('#stats tbody tr:nth-child(3)').classList.contains('hl-row'),!document.querySelector('#hlInfo').classList.contains('hidden')]);
 await p.click('#stats tbody tr:nth-child(3) td:nth-child(4)'); const off=await p.evaluate(()=>state.hl);
 log('U7 통계표 행 클릭 강조·해제',hl3[0]===2&&hl3[1]&&hl3[2]&&off===-1,JSON.stringify(hl3)+' → '+off);
 // DFI 카드: 설명은 툴팁 (지표 막대 마우스 오버·포커스)
 await p.hover('#gauges .gauge:nth-child(3)'); await p.waitForTimeout(150);
 const tt=await p.evaluate(()=>[document.querySelector('#tip').classList.contains('show'),document.querySelector('#tip').textContent.slice(0,12)]);
 log('U8 DFI 지표 툴팁',tt[0]&&tt[1].startsWith('M3'),tt[1]); await p.mouse.move(0,0);
 await p.click('#btnProfileNew'); await p.fill('#askInput','U빈'); await p.click('#askYes'); await p.waitForTimeout(200);
 log('U6 프로필 전환 시 요약 숨김',!(await p.isVisible('#runSum')),'');
 errsOK(p,'U'); await p.context().close();}

// V. 느린 브라우저: 5초 시간 제한 (Worker 없는 대체 실행에서 시계를 빠르게 흐르게 해 흉내)
{const p=await fresh(b,{init:()=>{window.Worker=undefined;const real=Date.now.bind(Date);let c=0;Date.now=()=>real()+(c++)*400;}});
 await p.click('#btnSample'); await p.waitForTimeout(300); await setRange(p,'#minDFI','100'); await p.waitForTimeout(450);
 await p.click('#btnGenerate'); await p.waitForFunction(()=>!document.querySelector('#btnGenerate').disabled,null,{timeout:60000}); await closeDiag(p);
 const r=await p.evaluate(()=>state.run), t=await p.textContent('#progText'), adv=await p.textContent('.run-advice');
 log('V1 5초 제한에서 멈춤',r.stop==='time'&&r.attempts<50000&&/시간 제한/.test(t),`${r.attempts}회 · ${t.slice(0,45)}`);
 log('V2 시간 제한 안내',/느려/.test(adv),adv.slice(0,50));
 errsOK(p,'V'); await p.context().close();}

// W. 다국어: 언어마다 새 페이지에서 화면 전체를 거치며 한글이 남지 않는지 확인
//    (언어 선택 목록의 '한국어'는 각 언어의 고유 이름이므로 검사에서 뺍니다)
{const HG=/[가-힣]/, hangul=s=>{const m=String(s).match(/[^\n]{0,30}[가-힣][^\n]{0,30}/);return m?m[0].trim():'';};
 const bodyText=p=>p.evaluate(()=>{const s=document.querySelector('.lang-pick');s.style.display='none';const t=document.body.innerText;s.style.display='';return t;});
 const attrText=p=>p.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>!e.closest('script,.lang-pick'))
   .flatMap(e=>['title','aria-label','placeholder','data-label','data-edited'].map(a=>e.getAttribute(a)).filter(Boolean)).join('\n'));
 // W0. 첫 실행: 브라우저 언어 감지·저장 / 두 번째 실행: 저장된 언어 우선
 for(const [loc,exp] of [['ko-KR','ko'],['en-US','en'],['ja-JP','en'],['zh-TW','en'],['fr-CA','en'],['es-MX','en'],['de-DE','en']]){   // ja·zh·fr·es는 보류(영어로)
  const p=await fresh(b,{locale:loc}); const r=await p.evaluate(()=>[document.documentElement.lang,document.querySelector('#langSelect').value,localStorage.getItem('dfiDuty:lang')]);
  log('W0 첫 실행 '+loc+' → '+exp,r[1]===exp&&r[2]===exp,r.join(' · ')); errsOK(p,'W0'); await p.context().close(); }
 {const p=await fresh(b,{locale:'en-US'}); await p.selectOption('#langSelect','ko'); await p.reload(); await p.waitForTimeout(200);
  const r=await p.evaluate(()=>[document.querySelector('#langSelect').value,document.querySelector('#btnGenerate').textContent,document.querySelectorAll('#langSelect option').length]);
  log('W0 두 번째 실행은 저장값(ko) 우선 (브라우저 en) · 언어 선택지 2개',r[0]==='ko'&&/[가-힣]/.test(r[1])&&r[2]===2,r.join(' · '));
  await p.evaluate(()=>localStorage.setItem('dfiDuty:lang','ja')); await p.reload(); await p.waitForTimeout(200);
  const h=await p.evaluate(()=>[LANG,localStorage.getItem('dfiDuty:lang')]);
  log('W0 보류한 언어(ja)가 저장돼 있으면 브라우저 언어(en)로 다시 고름',h[0]==='en'&&h[1]==='en',h.join(' · ')); errsOK(p,'W0'); await p.context().close();}
 // W1. 중국어·일본어 날짜 표기 해석 (12月25日, 25日, 2026年12月25日)
 {const p=await fresh(b); const g=await p.evaluate(()=>['12月25日','25日','2026年12月25日','12月20日~22日','20日-22日'].map(v=>fmtDays(parseDays(v,31).days)));
  log('W1 12月25日·25日 형식',JSON.stringify(g)==='["25","25","25","20~22","20~22"]',JSON.stringify(g)); errsOK(p,'W1'); await p.context().close();}
 for(const L of ['en']){
  const p=await fresh(b); const bad=[]; const chk=(where,s)=>{const h=hangul(s); if(h) bad.push(where+': '+h);};
  await p.selectOption('#langSelect',L); await p.waitForTimeout(100);
  await p.click('#btnSample'); await p.waitForTimeout(300);
  // 사전 점검 충돌: Emma의 희망일 5일을 제외일에도 넣음 / 열린 기간 안내
  await p.fill('#roster input[data-i="1"][data-f="avoid"]','5, 25'); await p.fill('#roster input[data-i="0"][data-f="avail"]','-5, 25-'); await p.waitForTimeout(500);
  const pc=await p.textContent('#precheck'); chk('사전 점검',pc); const conflict=/⚠️/.test(pc);
  await gen(p);
  await p.click('#btnMiniToggle'); await p.waitForTimeout(100); chk('미니 달력',await p.textContent('#candGrid'));
  await p.click('[data-dp="0"]'); chk('팝오버',await p.innerHTML('#dp')); await p.keyboard.press('Escape');
  await p.hover('#roster th[data-tip="level"]'); await p.waitForTimeout(100); const tip1=await p.innerHTML('#tip'); chk('명단 툴팁',tip1);
  await p.hover('#gauges .gauge:nth-child(3)'); await p.waitForTimeout(100); const tip2=await p.innerHTML('#tip'); chk('DFI 툴팁',tip2);
  await p.hover('[data-tt="dfiAbout"]'); await p.waitForTimeout(100); chk('DFI 설명 툴팁',await p.innerHTML('#tip')); await p.mouse.move(0,0);
  await p.click('#cal .duty-name'); await p.waitForTimeout(100); chk('강조 요약',await p.textContent('#hlInfo'));
  const l4=await p.evaluate(()=>state.result.cfg.people.findIndex(x=>x.level===4));
  await p.click('#cal [data-edit="5"]'); await p.selectOption('#editDuty',String(l4)); await p.selectOption('#editAssist','-1');
  chk('수동 교체 창',await p.innerHTML('#editDialog')); await p.click('#editApply'); await p.waitForTimeout(100); chk('실행 취소 막대',await p.textContent('#undoBar'));
  const docs=await p.evaluate(()=>({print:buildPrintDoc(false).replace(/<style>[\s\S]*?<\/style>/,''),csv:buildCSV(state.result)}));
  chk('출력 양식',docs.print); chk('CSV',docs.csv);
  chk('화면',await bodyText(p)); chk('속성',await attrText(p)); chk('문서 제목',await p.title());
  const tipsOK=tip1.length>50&&tip2.length>50;
  const msg=bad.length?bad.slice(0,3).join(' | '):!conflict?'사전 점검 충돌이 표시되지 않음':!tipsOK?'툴팁 비어 있음':docs.csv.split('\r\n')[0].slice(1,60);
  log('W2 '+L+' 한글 없음(화면·툴팁·팝오버·대화상자·출력·CSV)',!bad.length&&conflict&&tipsOK,msg);
  // 결과가 있는 채로 한국어로 → 한국어 복원, 다시 원래 언어로 → 한글 없음
  await p.selectOption('#langSelect','ko'); await p.waitForTimeout(150);
  const ko=await p.evaluate(()=>[document.documentElement.lang,document.querySelector('#calTitle').textContent,document.querySelector('#stats th').textContent,document.querySelector('#btnGenerate').textContent,document.querySelector('.run-tiles .k').textContent]);
  log('W3 '+L+' → 한국어 복원',ko[0]==='ko'&&/당직/.test(ko[1])&&ko[2]==='성명'&&ko[3].includes('당직표 생성')&&ko[4]==='시도 횟수',ko.join(' · '));
  await p.selectOption('#langSelect',L); await p.waitForTimeout(150);
  const again=hangul(await bodyText(p))||hangul(await attrText(p));
  log('W4 '+L+' 결과 표시 중 언어 재전환',!again,again||'정상');
  // 오류 대화상자(한도 합계 부족)·미배정 대화상자
  await setPeople(p,[{name:'a',level:1,max:'3'}]); await p.waitForTimeout(500);
  await p.click('#btnGenerate'); await p.waitForFunction(()=>document.querySelector('#diagDialog').open,null,{timeout:10000}); const e1=await p.textContent('#diagDialog'); await closeDiag(p);
  await setPeople(p,[{name:'x',level:2,avoid:'1~10'},{name:'y',level:2,avoid:'1~10'}]); await p.waitForTimeout(500);
  await p.click('#btnGenerate'); await p.waitForFunction(()=>!document.querySelector('#btnGenerate').disabled,null,{timeout:60000}); await p.waitForTimeout(150);
  const e2=await p.textContent('#diagDialog'); await closeDiag(p);
  const dh=hangul(e1)||hangul(e2)||hangul(await bodyText(p));
  log('W5 '+L+' 오류·미배정 대화상자',!dh&&e1.length>10&&e2.length>10,dh||e1.trim().slice(0,50));
  // 새로 고침 후에도 언어 유지
  await p.reload(); await p.waitForTimeout(300);
  const kept=await p.evaluate(()=>[document.documentElement.lang,document.querySelector('#langSelect').value]); const rh=hangul(await bodyText(p));
  log('W6 '+L+' 새로 고침 후 언어 유지',kept[0]===L&&kept[1]===L&&!rh,kept.join(',')+(rh?' · '+rh:''));
  errsOK(p,'W '+L); await p.context().close();
  // 좁은 화면(360px): 긴 번역으로 가로 넘침이 생기지 않는지
  {const q=await fresh(b,{vp:{width:360,height:740}}); await q.selectOption('#langSelect',L);
   await q.click('#btnSample'); await q.waitForTimeout(300); await gen(q);
   const ov=await q.evaluate(()=>document.documentElement.scrollWidth-innerWidth); log('W7 '+L+' 360px 가로 넘침 없음',ov<=0,'초과 '+ov+'px');
   errsOK(q,'W7 '+L); await q.context().close();}
 }
}

// X. v1.15: 내장 공휴일은 한국어에서만 · 목표 미달 원인 추정 · 통계 차이 툴팁
{const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(300);
 await p.selectOption('#ym','2027-1'); await p.waitForTimeout(200); await p.selectOption('#ym','2026-12'); await p.waitForTimeout(300);
 const koH=await p.inputValue('#holidays');
 log('X1 한국어: 내장 공휴일 자동 입력',/25/.test(koH),koH||'(비어 있음)');
 await p.selectOption('#langSelect','en'); await p.waitForTimeout(150);
 await p.selectOption('#ym','2026-10'); await p.waitForTimeout(300);
 const enH=await p.inputValue('#holidays'); const hint=await p.textContent('#holHint').catch(()=>'');
 log('X2 영어(한국 지역): 공휴일 자동 입력 안 함',enH.trim()===''&&/Built-in holidays are off/.test(hint),(enH||'(비어 있음)')+' · '+(hint||'').slice(0,60));
 await p.fill('#holidays','12'); await p.waitForTimeout(450);
 {const h3=await p.textContent('#holHint'); log('X3 영어: 직접 입력한 공휴일 유지·안내 숨김',(await p.inputValue('#holidays'))==='12'&&!h3.trim(),'12 · '+(h3||'(안내 없음)'));}
 await p.selectOption('#langSelect','ko'); await p.waitForTimeout(150);
 // 목표 100 → 대개 미달: 원인 목록과 추정 최고점
 await p.selectOption('#ym','2027-1'); await p.waitForTimeout(200); await p.selectOption('#ym','2026-12'); await p.waitForTimeout(300);
 await setRange(p,'#minDFI','100'); await p.waitForTimeout(300); await gen(p);
 const dg=await p.evaluate(()=>{const d=document.querySelector('#dfiDiag details');if(!d)return null;d.open=true;return {n:d.querySelectorAll('li').length,fix:d.querySelectorAll('.fix').length,ub:(d.querySelector('.ub')||{}).textContent||''};});
 log('X4 목표 미달 → 원인·개선 목록',dg&&dg.n>=1&&dg.fix>=1&&/\d/.test(dg.ub),dg?`${dg.n}개 · ${dg.ub}`:'목록 없음');
 // 통계 차이 칸 툴팁
 const why=await p.$('#stats td.why');
 if(why){await why.hover(); await p.waitForTimeout(300); const tt=await p.textContent('#tip');
   log('X5 통계 차이 칸 툴팁',/실제/.test(tt)&&/기대/.test(tt),tt.replace(/\s+/g,' ').slice(0,80));}
 else log('X5 통계 차이 칸 툴팁',true,'±1 이상 차이 없음(표시 대상 없음)');
 await p.hover('#stats th[data-tt="statDiff"]'); await p.waitForTimeout(300);
 log('X6 차이 열 머리글 툴팁',/실제 − 기대/.test(await p.textContent('#tip')),'');
 // 영어에서 원인 목록·툴팁에 한글 없음
 await p.selectOption('#langSelect','en'); await p.waitForTimeout(200);
 const enDiag=await p.evaluate(()=>{const d=document.querySelector('#dfiDiag');return d?d.textContent:'';});
 let enTip=''; const w2=await p.$('#stats td.why'); if(w2){await w2.hover();await p.waitForTimeout(300);enTip=await p.textContent('#tip');}
 const hg=/[가-힣]/.test(enDiag+enTip);
 log('X7 영어: 원인 목록·통계 툴팁 번역',!hg,hg?(enDiag+enTip).match(/.{0,20}[가-힣]+.{0,20}/)[0]:enDiag.replace(/\s+/g,' ').slice(0,70));
 errsOK(p,'X'); await p.context().close();}

// Y. v1.16: 최하단 사용법 영상 링크 → 재생 레이어
{const p=await fresh(b);
 const foot=await p.evaluate(()=>{const f=document.querySelector('footer.app-foot');const m=document.querySelector('main');return !!f&&!!(m.compareDocumentPosition(f)&Node.DOCUMENT_POSITION_FOLLOWING);});
 log('Y1 본문 아래 바닥글에 영상 링크',foot&&(await p.textContent('#btnGuide')).includes('사용법 영상'),'');
 await p.click('#btnGuide'); await p.waitForTimeout(300);
 const st=await p.evaluate(()=>{const v=document.querySelector('#guideVideo');return {open:document.querySelector('#guideDialog').open,src:v.getAttribute('src')||'',ko:document.querySelector('[data-vlang="ko"]').getAttribute('aria-pressed')};});
 log('Y2 클릭 → 레이어 열림·한국어 영상',st.open&&/guide-ko-30s\.mp4$/.test(st.src)&&st.ko==='true',st.src);
 await p.click('[data-vlang="en"]'); await p.waitForTimeout(200);
 log('Y3 English 전환',/guide-en-30s\.mp4$/.test(await p.getAttribute('#guideVideo','src')),'');
 await p.keyboard.press('Escape'); await p.waitForTimeout(200);
 const cl=await p.evaluate(()=>{const v=document.querySelector('#guideVideo');return {open:document.querySelector('#guideDialog').open,src:v.getAttribute('src'),paused:v.paused};});
 log('Y4 Esc로 닫으면 정지·영상 해제',!cl.open&&!cl.src&&cl.paused,JSON.stringify(cl));
 await p.click('#btnGuide'); await p.waitForTimeout(200); await p.click('#guideClose'); await p.waitForTimeout(150);
 const c2=await p.evaluate(()=>document.querySelector('#guideDialog').open);
 await p.click('#btnGuide'); await p.waitForTimeout(200); await p.mouse.click(5,5); await p.waitForTimeout(150);
 const c3=await p.evaluate(()=>document.querySelector('#guideDialog').open);
 log('Y5 ×·바깥 클릭으로 닫힘',!c2&&!c3,'');
 await p.selectOption('#langSelect','en'); await p.waitForTimeout(150);
 await p.click('#btnGuide'); await p.waitForTimeout(200);
 const ja=await p.evaluate(()=>[document.querySelector('#btnGuide').textContent,document.querySelector('#guideTitle').textContent,document.querySelector('#guideVideo').getAttribute('src')]);
 log('Y6 다른 언어: 번역·영어 영상',!/[가-힣]/.test(ja[0]+ja[1])&&/guide-en/.test(ja[2]),ja.join(' · '));
 errsOK(p,'Y'); await p.context().close();}

// Z. v1.17: 첫 방문 안내 띠 · 머리글 ? 버튼
{const p=await fresh(b); const vis=()=>p.evaluate(()=>!document.querySelector('#welcome').classList.contains('hidden'));
 log('Z1 첫 방문: 안내 띠 표시',await vis(),'');
 await p.click('#btnHelp'); await p.waitForTimeout(200);
 const op=await p.evaluate(()=>[document.querySelector('#guideDialog').open,document.querySelector('#guideVideo').getAttribute('src')]);
 log('Z2 ? 버튼 → 영상 레이어',op[0]&&/guide-ko/.test(op[1]),op[1]||'');
 await p.keyboard.press('Escape'); await p.waitForTimeout(150);
 log('Z3 영상을 열면 안내 띠 사라짐',!(await vis()),'');
 await p.reload(); await p.waitForTimeout(300);
 log('Z4 새로 고침 후에도 다시 안 나옴',!(await vis()),'');
 errsOK(p,'Z'); await p.context().close();}
{const p=await fresh(b); const vis=()=>p.evaluate(()=>!document.querySelector('#welcome').classList.contains('hidden'));
 await p.click('#wClose'); await p.waitForTimeout(150); const a=!(await vis()); await p.reload(); await p.waitForTimeout(300);
 log('Z5 × 로 닫으면 사라지고 유지',a&&!(await vis()),'');
 errsOK(p,'Z5'); await p.context().close();}
{const p=await fresh(b); const vis=()=>p.evaluate(()=>!document.querySelector('#welcome').classList.contains('hidden'));
 await p.click('#wSample'); await p.waitForTimeout(400); const kept=await vis();
 const n=await p.evaluate(()=>state.people.length);
 await gen(p); const after=await vis();
 log('Z6 샘플 체험: 명단 불러옴·안내 유지 → 생성하면 사라짐',kept&&n>0&&!after,`명단 ${n}명`);
 errsOK(p,'Z6'); await p.context().close();}
{// 이미 쓰던 사람: 저장된 명단이 있고 안내 기록이 없는 경우
 const p=await fresh(b); await p.click('#btnSample'); await p.waitForTimeout(800);
 await p.evaluate(()=>localStorage.removeItem('dfiDuty:welcomeDone')); await p.reload(); await p.waitForTimeout(300);
 log('Z7 저장된 명단이 있으면 안내 띠 없음',await p.evaluate(()=>document.querySelector('#welcome').classList.contains('hidden')),'');
 errsOK(p,'Z7'); await p.context().close();}
{const p=await fresh(b); await p.selectOption('#langSelect','en'); await p.waitForTimeout(150);
 const tx=await p.evaluate(()=>document.querySelector('#welcome').textContent+document.querySelector('#btnHelp').title);
 log('Z8 다른 언어: 안내 띠·? 버튼 번역',!/[가-힣]/.test(tx),tx.replace(/\s+/g,' ').trim().slice(0,70));
 errsOK(p,'Z8'); await p.context().close();}

// AA. v1.19: 이름 끌어 놓기 맞바꾸기 · 규칙 위반 빨간 테두리 · [무시]
{const p=await fresh(b); await p.click('#wClose'); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 await p.evaluate(()=>document.querySelector('#cal').scrollIntoView({block:'center'})); await p.waitForTimeout(150);
 const drag=async(a,c)=>{const sb=await (await p.$(`#cal [data-day="${a}"] .duty-name`)).boundingBox(),db=await (await p.$(`#cal [data-day="${c}"]`)).boundingBox();
   await p.mouse.move(sb.x+sb.width/2,sb.y+sb.height/2);await p.mouse.down();await p.mouse.move(sb.x+20,sb.y+10,{steps:3});
   await p.mouse.move(db.x+db.width/2,db.y+db.height/2,{steps:6});await p.mouse.up();await p.waitForTimeout(250);};
 // 규칙에 맞는 맞바꿈 / 어긋나는 맞바꿈 날 쌍을 규칙 점검 함수로 찾기
 const pair=await p.evaluate(()=>{const R=state.result,N=R.cal.N,P=R.cfg.people;let ok=null,bad=null;
   for(let a=1;a<=N&&(!ok||!bad);a++)for(let c=a+1;c<=N;c++){const A=R.duty[a][0],C=R.duty[c][0];if(A<0||C<0||A===C)continue;
     if(P[A].level>=4||P[C].level>=4)continue;
     const d=R.duty.map(r=>r.slice());[d[a][0],d[c][0]]=[C,A];const T={...R,duty:d};
     const v=ruleViolations(T,a,d[a][0],-1).length+ruleViolations(T,c,d[c][0],-1).length;
     if(!v&&!ok)ok=[a,c];if(v&&!bad)bad=[a,c];}
   return {ok,bad};});
 const dutyAt=pr=>p.evaluate(([a,c])=>[state.result.duty[a][0],state.result.duty[c][0]],pr);
 const b0=await dutyAt(pair.ok);
 await drag(...pair.ok);
 const s1=await dutyAt(pair.ok), u1=await p.evaluate(()=>!document.querySelector('#undoBar').classList.contains('hidden')), hl1=await p.evaluate(()=>state.hl);
 log('AA1 끌어 놓기 → 두 날 맞바꿈·실행 취소 막대·옮긴 사람 강조',s1[0]===b0[1]&&s1[1]===b0[0]&&u1&&hl1===b0[0],pair.ok.join('↔'));
 await p.click('#undoBtn'); await p.waitForTimeout(200);
 log('AA2 실행 취소로 원래대로',JSON.stringify(await dutyAt(pair.ok))===JSON.stringify(b0),'');
 await drag(...pair.bad);
 const v=await p.$$eval('#cal .cell.violate',x=>x.map(c=>[c.dataset.day,c.title,!!c.querySelector('[data-ignore]')]));
 log('AA3 규칙 위반 → 빨간 테두리·이유·[무시]',v.length>=1&&v.every(x=>x[1].includes('⚠️')&&x[2]),v.map(x=>x[0]+': '+x[1].slice(0,30)).join(' / '));
 await p.selectOption('#langSelect','en'); await p.waitForTimeout(150);
 const enT=await p.$$eval('#cal .cell.violate',x=>x.map(c=>c.title+c.textContent).join(''));
 log('AA4 언어 전환 시 이유·버튼 번역',!/[가-힣]/.test(enT)&&/Ignore/.test(enT),enT.slice(0,60));
 await p.selectOption('#langSelect','ko'); await p.waitForTimeout(150);
 await p.click('#cal [data-ignore]'); await p.waitForTimeout(150);
 log('AA5 [무시] → 그 날 빨간 표시만 사라짐',(await p.$$('#cal .cell.violate')).length===v.length-1,'');
 // 같은 칸 안에서 놓으면 변화 없음, 끌기 뒤 클릭으로 강조되지 않음
 const d0=await p.evaluate(()=>state.result.duty.join());
 const sb=await (await p.$('#cal [data-day="1"] .duty-name')).boundingBox();
 await p.mouse.move(sb.x+5,sb.y+5);await p.mouse.down();await p.mouse.move(sb.x+15,sb.y+8,{steps:3});await p.mouse.up();await p.waitForTimeout(150);
 log('AA6 같은 칸에 놓으면 변화 없음(강조만)',(await p.evaluate(()=>state.result.duty.join()))===d0&&(await p.evaluate(()=>state.hl===state.result.duty[1][0])),'');
 // ✎ 수동 교체: 전날 당직자(레벨 2~3)를 다음 날에 넣으면 배정 제외일 위반 → 빨간 테두리
 const tgt=await p.evaluate(()=>{const R=state.result,P=R.cfg.people;for(let d=2;d<=R.cal.N;d++){const k=R.duty[d-1][0];if(k>=0&&P[k].level>1&&P[k].level<4&&R.duty[d][0]!==k&&!R.flags.has(d))return [d,k];}return null;});
 await p.click(`#cal [data-edit="${tgt[0]}"]`); await p.waitForTimeout(150);
 await p.selectOption('#editDuty',String(tgt[1])); await p.click('#editApply'); await p.waitForTimeout(200);
 log('AA7 ✎ 수동 교체 위반도 빨간 테두리',await p.evaluate(d=>document.querySelector(`#cal [data-day="${d}"]`).classList.contains('violate'),tgt[0]),`${tgt[0]}일`);
 errsOK(p,'AA'); await p.context().close();}

// AB. v1.20: 상위 3개 안은 생성된 그대로 보존 · 카드를 누르면 처음 안으로 되돌림
{const p=await fresh(b); await p.click('#wClose'); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 const o=await p.evaluate(()=>({d:state.cands[0].duty.join(),v:state.cands[0].dfi.total.toFixed(1)}));
 await p.evaluate(()=>{swapDays(2,10);swapDays(5,20);}); await p.waitForTimeout(200);
 const m=await p.evaluate(()=>({cand:state.cands[0].duty.join(),res:state.result.duty.join(),card:document.querySelector('[data-cand="0"] .cand-score').textContent,line:!!document.querySelector('[data-cand="0"] .cand-edit')}));
 log('AB1 수동 변경해도 1안 카드·원본은 그대로',m.cand===o.d&&m.res!==o.d&&m.card===o.v&&m.line,`카드 ${m.card}`);
 await p.click('[data-cand="0"]'); await p.waitForTimeout(200);
 const r=await p.evaluate(()=>({res:state.result.duty.join(),ed:state.result.edited.size,viol:document.querySelectorAll('#cal .violate').length,line:!!document.querySelector('.cand-edit'),dfi:state.result.dfi.total.toFixed(1)}));
 log('AB2 1안 카드를 누르면 처음 1안으로',r.res===o.d&&!r.ed&&!r.viol&&!r.line&&r.dfi===o.v,`DFI ${r.dfi}`);
 await p.click('#undoBtn'); await p.waitForTimeout(200);
 log('AB3 실행 취소로 수정한 당직표 복원',await p.evaluate(()=>state.result.edited.size)===4,'');
 await p.click('[data-cand="1"]'); await p.waitForTimeout(200);
 const s2=await p.evaluate(()=>({sel:state.sel,same:state.result.duty.join()===state.cands[1].duty.join(),copy:state.result!==state.cands[1],c0:state.cands[0].duty.join()}));
 log('AB4 다른 안 선택: 그 안의 처음 배정(사본), 1안 원본 유지',s2.sel===1&&s2.same&&s2.copy&&s2.c0===o.d,'');
 await p.evaluate(()=>swapDays(3,4)); await p.click('[data-cand="0"]'); await p.waitForTimeout(200);
 log('AB5 2안 수정 후 1안 선택 → 처음 1안',await p.evaluate(()=>state.sel===0&&state.result.duty.join()===state.cands[0].duty.join()&&!state.result.edited.size),'');
 errsOK(p,'AB'); await p.context().close();}

// AC. v1.20.1: 끌기 시작 시 강조 · 출력 옵션 기본값
{const p=await fresh(b); await p.click('#wClose'); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 await p.evaluate(()=>document.querySelector('#cal').scrollIntoView({block:'center'})); await p.waitForTimeout(150);
 const pid=await p.evaluate(()=>state.result.duty[3][0]);
 const sb=await (await p.$('#cal [data-day="3"] .duty-name')).boundingBox();
 await p.mouse.move(sb.x+sb.width/2,sb.y+sb.height/2); await p.mouse.down(); await p.mouse.move(sb.x+30,sb.y+20,{steps:4});
 const mid=await p.evaluate(id=>({hl:state.hl,bold:[...document.querySelectorAll('#cal .duty-name.highlight-bold')].every(e=>+e.dataset.pid===id),n:document.querySelectorAll('#cal .highlight-bold').length,dim:document.querySelector('#cal').classList.contains('has-hl')}),pid);
 await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(150);
 log('AC1 끌기 시작하면 그 사람의 근무일 강조',mid.hl===pid&&mid.bold&&mid.n>=1&&mid.dim,`${mid.n}일 강조`);
 log('AC2 Esc로 끌기 취소 시 배정 그대로',await p.evaluate(id=>state.result.duty[3][0]===id,pid),'');
 const po=await p.evaluate(()=>['poStats','poDFI','poHL','poSign'].map(i=>document.getElementById(i).checked));
 log('AC3 출력 옵션 기본값: 통계표만 켬',JSON.stringify(po)==='[true,false,false,false]',JSON.stringify(po));
 const doc=await p.evaluate(()=>buildPrintDoc(false));
 log('AC4 기본 출력물: 결재란·DFI 요약 없음',!/결재/.test(doc)&&!/공정성 지수|DFI 요약/.test(doc.replace(/<style[\s\S]*?<\/style>/g,'')),'');
 errsOK(p,'AC'); await p.context().close();}

// AD. v1.20.2: 실행 그래프 — 미배정 안 표시와 점수 하락 구간
{const p=await fresh(b); await p.click('#wClose'); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 const none=await p.evaluate(()=>{state.run.hist=[{a:1,total:70,unf:0},{a:9,total:75,unf:0}];state.run.attempts=500;renderRunSummary();
   return {note:!!document.querySelector('.run-note'),hollow:document.querySelectorAll('#runSvg circle[fill="#fff"]').length,dash:document.querySelectorAll('#runSvg line[stroke="var(--bad)"]').length};});
 log('AD1 미배정 없는 기록: 빨간 표시·설명 없음',!none.note&&!none.hollow&&!none.dash,JSON.stringify(none));
 const st=await p.evaluate(()=>{state.run.hist=[{a:1,total:68.2,unf:1},{a:3,total:71,unf:1},{a:4,total:67.6,unf:0},{a:11,total:73.6,unf:0}];state.run.attempts=2000;renderRunSummary();
   const svg=document.querySelector('#runSvg');return {note:(document.querySelector('.run-note')||{}).textContent||'',hollow:svg.querySelectorAll('circle[fill="#fff"]').length,
     dash:svg.querySelectorAll('line[stroke="var(--bad)"][stroke-dasharray]').length,txt:[...svg.querySelectorAll('text[fill="var(--bad)"]')].map(x=>x.textContent)};});
 log('AD2 미배정 안: 빨간 속빈 점·하락 점선·라벨·설명',st.hollow===2&&st.dash===1&&st.txt.length===2&&/미배정/.test(st.note),st.txt.join(' / '));
 await p.selectOption('#langSelect','en'); await p.waitForTimeout(200);
 const fr=await p.evaluate(()=>document.querySelector('.run-chart').textContent);
 log('AD3 다른 언어: 그래프 라벨·설명 번역',!/[가-힣]/.test(fr),fr.replace(/\s+/g,' ').slice(0,60));
 errsOK(p,'AD'); await p.context().close();}

// AE. v1.21: QR 공유 · 공유받은 당직표(보기 전용) · 출력물 QR
{const p=await fresh(b); await p.click('#wClose'); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 await p.evaluate(()=>{state.result.cfg.people[0].name='김|민~정';swapDays(2,10);});
 await p.click('#btnShare'); await p.waitForTimeout(250);
 const url=await p.inputValue('#shareLink'), hasQR=!!(await p.$('#shareQR svg path'));
 log('AE1 [QR로 공유] → QR·링크(#s=)·개인정보 안내',hasQR&&/#s=[A-Za-z0-9_-]+$/.test(url)&&!!(await p.$('#shareDialog .share-warn')),`링크 ${url.length}자`);
 const ref=await p.evaluate(()=>({d:state.result.duty.join(),a:state.result.assist.join(),y:state.result.cfg.year,m:state.result.cfg.month}));
 await p.click('#shareClose');
 // 출력물 QR 옵션
 log('AE2 출력 옵션 QR 기본 꺼짐',!(await p.isChecked('#poQR')),'');
 await p.check('#poQR'); const doc=await p.evaluate(()=>buildPrintDoc(false));
 log('AE3 QR 켜면 출력물 머리에 QR',/class="ps-qr"><svg/.test(doc),'');
 // 공유받은 쪽: 다른 브라우저(저장된 명단 있음)에서 링크 열기
 const q=await fresh(b); await q.click('#wClose'); await q.click('#btnSample'); await q.waitForTimeout(800);
 const before=await q.evaluate(()=>JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])));
 await q.goto(FILE+url.slice(url.indexOf('#'))); await q.waitForTimeout(400);
 const sh=await q.evaluate(()=>({mode:document.body.classList.contains('shared-mode'),d:state.shared.duty.join(),a:state.shared.assist.join(),n0:state.shared.cfg.people[0].name,
   mainHidden:getComputedStyle(document.querySelector('#ctrlCard')).display==='none',cells:document.querySelectorAll('#shCal .cell:not(.empty)').length}));
 log('AE4 링크 열기 → 보기 전용 화면·배정 그대로',sh.mode&&sh.d===ref.d&&sh.a===ref.a&&sh.mainHidden&&sh.cells>=28,`이름0 "${sh.n0}"`);
 log('AE5 이름의 | ~ 는 공백으로',sh.n0==='김 민 정','');
 await q.click('#shCal [data-spid="2"]'); await q.waitForTimeout(150);
 const hl=await q.evaluate(()=>({n:document.querySelectorAll('#shCal .highlight-bold').length,line:!document.querySelector('#shPerson').classList.contains('hidden')}));
 log('AE6 이름 누르면 강조·근무일 줄',hl.n>=1&&hl.line,`${hl.n}칸`);
 const after=await q.evaluate(()=>JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])));
 log('AE7 받는 쪽 저장 데이터 변경 없음',before===after,'');
 await q.selectOption('#langSelect','en'); await q.waitForTimeout(200);
 const es=await q.evaluate(()=>document.querySelector('#sharedView').textContent);
 log('AE8 다른 언어: 공유 화면 번역',!/[가-힣]/.test(es.replace(/김 민 정/g,'')),es.replace(/\s+/g,' ').slice(0,60));
 await q.click('#shExit'); await q.waitForTimeout(500);
 log('AE9 [닫고 앱 사용하기] → 원래 앱·내 명단',await q.evaluate(()=>!document.body.classList.contains('shared-mode')&&!location.hash&&state.people.length>0),'');
 // 깨진 링크
 await q.goto(FILE+'#s=@@@broken'); await q.waitForTimeout(600);
 log('AE10 깨진 링크 → 보통 화면·안내',await q.evaluate(()=>!document.body.classList.contains('shared-mode')&&!location.hash),await q.textContent('#toast'));
 errsOK(p,'AE'); errsOK(q,'AE-q'); await q.context().close(); await p.context().close();}

// AF. v1.23: 익명 사용 통계 — 공개 사이트(https)에서만, 이름 등 데이터는 보내지 않음
{const html=require('fs').readFileSync(FILE.replace('file://',''),'utf8'), BASE='https://onlymarch.net/app/duty/';
 const FAKE=`(function(){var g=window.goatcounter||{};window.__gc=[{pv:typeof g.path==='function'?g.path(location.pathname+location.search):location.pathname}];g.count=function(o){window.__gc.push(o)};window.goatcounter=g;})();`;
 const ctx=await b.newContext({viewport:{width:1280,height:900},locale:'ko-KR'}); const net=[];
 await ctx.route('**/*',r=>{const u=r.request().url();net.push(u);
   if(u.startsWith(BASE))return r.fulfill({status:200,contentType:'text/html',body:html});
   if(u==='https://gc.zgo.at/count.js')return r.fulfill({status:200,contentType:'application/javascript',body:FAKE});
   return r.abort();});
 const p=await ctx.newPage(); p.errs=[]; p.on('pageerror',e=>p.errs.push('pageerror: '+e.message));
 await p.goto(BASE); await p.waitForTimeout(400); await classic(p);
 await p.click('#wClose'); await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 await p.click('#btnShare'); await p.waitForTimeout(150); const url=await p.inputValue('#shareLink'); await p.click('#shareClose');
 const gc=await p.evaluate(()=>window.__gc), names=await p.evaluate(()=>state.people.map(x=>x.name));
 const evs=gc.filter(x=>x.event).map(x=>x.path);
 log('AF1 https: 방문 1건 + 기능 이름만',gc[0].pv==='/dutywebapp/'&&evs.includes('ev/generate')&&evs.includes('ev/qr-share')&&gc.every(x=>Object.keys(x).every(k=>['pv','path','title','event'].includes(k))),evs.join(' '));
 log('AF2 보내는 내용에 이름 없음',!names.some(n=>JSON.stringify(gc).includes(n)),'');
 const q=await ctx.newPage(); await q.goto(url); await q.waitForTimeout(400);
 const sv=await q.evaluate(()=>window.__gc[0].pv);
 log('AF3 공유 링크 방문: 경로만(?shared), # 뒤 미전송',sv==='/dutywebapp/?shared'&&!net.some(u=>u.includes('gc.zgo')&&u.includes('#')),sv);
 errsOK(p,'AF'); await ctx.close();}
{const p=await fresh(b); const req=[]; p.on('request',r=>req.push(r.url())); await p.reload(); await p.waitForTimeout(300);
 log('AF5 파일로 열면 통계 요청 없음',!req.some(u=>u.includes('gc.zgo.at'))&&!(await p.$('#gcScript')),'');
 await p.selectOption('#langSelect','en'); await p.waitForTimeout(150);
 log('AF6 안내 문구 번역',!/[가-힣]/.test(await p.textContent('.stats-note')),(await p.textContent('.stats-note')).replace(/\s+/g,' ').trim().slice(0,40));
 errsOK(p,'AF5'); await p.context().close();}

// AG. v1.24: 캘린더 파일(.ics) — 종일 일정, '[당직] 이름'·'[백업] 이름', 전체/한 사람, 백업 포함 선택, 형식(CRLF·75바이트 접기·이스케이프)
{const p=await fresh(b); await p.click('#wClose'); await p.click('#btnSample'); await p.waitForTimeout(300);
 await p.evaluate(()=>{state.people[0].name='김,민;정';scheduleSave();}); await p.waitForTimeout(450); await gen(p);
 const R=await p.evaluate(()=>({duty:state.result.duty.map((r,d)=>d?r[0]:-1),assist:state.result.assist.map((r,d)=>d?r[0]:-1),names:state.result.cfg.people.map(x=>x.name)}));
 const get=async()=>{const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#icsSave')]);return require('fs').readFileSync(await dl.path(),'utf8');};
 const evs=txt=>txt.split('BEGIN:VEVENT').slice(1).map(x=>{const un=x.replace(/\r\n /g,'');return {start:(un.match(/DTSTART;VALUE=DATE:(\d+)/)||[])[1],end:(un.match(/DTEND;VALUE=DATE:(\d+)/)||[])[1],sum:((un.match(/SUMMARY:(.*)\r\n/)||[])[1]||'')};});
 await p.click('#btnIcs'); await p.waitForTimeout(150);
 const all=await get(), ea=evs(all), nD=R.duty.filter((k,d)=>d>0&&k>=0).length, nA=R.assist.filter(a=>a>=0).length;
 log('AG1 전체: 정규+백업 일정 수·종일(DATE)',ea.length===nD+nA&&ea.every(e=>e.start&&e.end&&+e.end>+e.start),`${ea.length}개`);
 const lines=all.split('\r\n'); const long=lines.filter(l=>Buffer.byteLength(l,'utf8')>75).length;
 log('AG2 형식: CRLF·75바이트 줄 접기·VCALENDAR',/^BEGIN:VCALENDAR\r\n/.test(all)&&/END:VCALENDAR\r\n$/.test(all)&&!/[^\r]\n/.test(all)&&!long,`긴 줄 ${long}`);
 log('AG3 제목 [당직] 이름·쉼표/세미콜론 이스케이프',ea.some(e=>e.sum==='[당직] 김\\,민\\;정')&&ea.every(e=>/^\[(당직|백업)\] /.test(e.sum)),ea[0].sum);
 const who=R.assist.find(a=>a>=0);
 await p.click('#btnIcs'); await p.selectOption('#icsPerson',String(who)); await p.waitForTimeout(100);
 const one=evs(await get()), expOne=R.duty.filter((k,d)=>d>0&&k===who).length+R.assist.filter(a=>a===who).length;
 log('AG4 한 사람(이름 고르면 자동 선택)·백업 포함',one.length===expOne&&one.every(e=>e.sum.endsWith(' '+R.names[who])),`${one.length}개`);
 await p.click('#btnIcs'); await p.check('input[name="icsWho"][value="one"]'); await p.selectOption('#icsPerson',String(who)); await p.uncheck('#icsAssist');
 const cnt=await p.textContent('#icsCount'); const dOnly=evs(await get());
 log('AG5 백업 제외 시 정규만',dOnly.every(e=>e.sum.startsWith('[당직]'))&&dOnly.length===R.duty.filter((k,d)=>d>0&&k===who).length,cnt);
 await p.selectOption('#langSelect','en'); await p.waitForTimeout(150); await p.click('#btnIcs'); await p.waitForTimeout(150);
 const fr=(await p.textContent('#icsDialog')).replace(/김,민;정/g,'');
 const frE=evs(await get());
 log('AG6 다른 언어: 대화상자·일정 제목 번역',!/[가-힣]/.test(fr)&&frE.every(e=>/^\[(Call|Backup)\] /.test(e.sum)),frE[0].sum);
 // 공유받은 화면: 이름을 누른 사람이 기본 선택
 await p.selectOption('#langSelect','ko'); await p.click('#btnShare'); await p.waitForTimeout(150); const url=await p.inputValue('#shareLink'); await p.click('#shareClose');
 const q=await fresh(b); await q.goto(FILE+url.slice(url.indexOf('#'))); await q.waitForTimeout(400);
 await q.click(`#shCal [data-spid="${who}"]`); await q.click('#shIcs'); await q.waitForTimeout(150);
 const sel=await q.evaluate(()=>[document.querySelector('input[name="icsWho"][value="one"]').checked,document.querySelector('#icsPerson').value]);
 log('AG7 공유받은 화면 [캘린더에 추가] → 강조한 사람 기본 선택',sel[0]&&+sel[1]===who,'');
 errsOK(p,'AG'); errsOK(q,'AG-q'); await q.context().close(); await p.context().close();}

// AH. v1.25: 하루 여러 명(슬롯) — 설정 화면, 엔진 규칙, 통계, 교체, 출력·CSV·캘린더·QR, 사전 점검
{const p=await fresh(b); await p.click('#wClose'); await p.click('#btnSample'); await p.waitForTimeout(300);
 const fold0=await p.evaluate(()=>({open:document.querySelector('#slotFold').open,sum:document.querySelector('#slotSum').textContent,vis:document.querySelector('#slotTbl').checkVisibility()}));
 log('AH0 기본: 접힘·요약 "매일 1명(모든 레벨)"',!fold0.open&&!fold0.vis&&fold0.sum==='매일 1명(모든 레벨)',fold0.sum);
 await p.click('#slotFold > summary'); await p.waitForTimeout(100);
 // 월요일: 2명, 상급 = Lv1·2, 하급 = Lv3·4 → 월~금 적용, 이름 입력
 await p.selectOption('[data-slot-n="1"]','2');
 for(const l of [3,4]) await p.click(`[data-slot-row="1"][data-slot="0"][data-lv="${l}"]`);
 for(const l of [1,2]) await p.click(`[data-slot-row="1"][data-slot="1"][data-lv="${l}"]`);
 await p.click('#slotCopyWk'); await p.fill('[data-slot-name="0"]','상급'); await p.fill('[data-slot-name="1"]','하급'); await p.waitForTimeout(600);
 const cfg=await p.evaluate(()=>buildCfg().slots);
 log('AH1 설정: 월~금 2명(Lv1·2 / Lv3·4), 주말·공휴일 1명',JSON.stringify(cfg.pat)==='[[15],[3,12],[3,12],[3,12],[3,12],[3,12],[15],[15]]'&&cfg.names[0]==='상급',JSON.stringify(cfg.pat));
 await p.reload(); await p.waitForTimeout(400);
 const sum2=await p.evaluate(()=>[document.querySelector('#slotFold').open,document.querySelector('#slotSum').textContent]);
 log('AH2a 새로 고침 후 다시 접힘·바뀐 설정 요약',!sum2[0]&&/월~금 2명\(상급 Lv1·2 · 하급 Lv3·4\)/.test(sum2[1])&&/토·일·공휴일 1명\(모든 레벨\)/.test(sum2[1]),sum2[1]);
 await p.click('#slotFold > summary'); await p.waitForTimeout(100);
 log('AH2 새로 고침 후 설정 유지',await p.evaluate(()=>JSON.stringify(buildCfg().slots.pat)==='[[15],[3,12],[3,12],[3,12],[3,12],[3,12],[15],[15]]'&&(document.querySelector('[data-slot-name="1"]').value==='하급')),'');
 await gen(p);
 const chk=await p.evaluate(()=>{const R=state.result,P=R.cfg.people,M=Engine.slotMasks(R.cfg,R.cal);let bad=[];
   for(let d=1;d<=R.cal.N;d++){const row=R.duty[d],seen=new Set();if(row.length!==M[d].length)bad.push(d+':len');
     row.forEach((k,s)=>{if(k<0)return;if(!((M[d][s]>>(P[k].level-1))&1))bad.push(d+':lv');if(seen.has(k))bad.push(d+':dup');seen.add(k);
       const a=R.assist[d][s];if(P[k].level>=4){if(a<0||P[a].level!==3||seen.has(a))bad.push(d+':bk');seen.add(a);}});}
   const st=getStats(R),fill=R.duty.reduce((n,r,d)=>n+(d?r.filter(k=>k>=0).length:0),0),es=st.reduce((a,x)=>a+x.exp,0);
   return {bad,wk:R.duty.filter((r,d)=>d&&!R.cal.days[d].isHol).every(r=>r.length===2),we:R.duty.filter((r,d)=>d&&R.cal.days[d].isHol).every(r=>r.length===1),expOK:Math.abs(es-fill)<1e-6};});
 log('AH3 생성: 평일 2명·휴일 1명, 슬롯 레벨·중복·레벨 4 백업 규칙',!chk.bad.length&&chk.wk&&chk.we,chk.bad.slice(0,3).join(' ')||'규칙 위반 0');
 log('AH4 기대 근무수 합 = 채운 자리 수',chk.expOK,'');
 const th=await p.$$eval('#stats thead th',x=>x.map(e=>e.textContent.trim()));
 log('AH5 통계표 슬롯별 열',th.includes('상급')&&th.includes('하급'),th.slice(8,11).join(' '));
 const wd=await p.evaluate(()=>{for(let d=1;d<=state.result.cal.N;d++) if(state.result.duty[d].length===2) return d;});
 await p.click(`#cal [data-edit="${wd}"]`); await p.waitForTimeout(150);
 const nSel=await p.$$eval('#editRows .ed-duty',x=>x.length);
 // 상급 자리에 레벨 3 사람을 넣으면 경고
 const lv3=await p.evaluate(()=>state.result.cfg.people.findIndex(x=>x.level===3));
 await p.selectOption('#editDuty',String(lv3)); await p.waitForTimeout(100);
 const warn=await p.textContent('#editWarn');
 log('AH6 수동 교체: 자리마다 선택칸·슬롯 레벨 경고',nSel===2&&/Lv1·2/.test(warn),warn.replace(/\s+/g,' ').slice(0,50));
 await p.click('#editApply'); await p.waitForTimeout(200);
 log('AH7 적용 후 그날 빨간 테두리',await p.evaluate(d=>document.querySelector(`#cal [data-day="${d}"]`).classList.contains('violate'),wd),'');
 await p.click('#undoBtn'); await p.waitForTimeout(150);
 const csv=await p.evaluate(()=>buildCSV(state.result)), ics=await p.evaluate(()=>buildICS(state.result,-1,true));
 log('AH8 CSV 자리 열·캘린더 제목 [슬롯 이름]',/"자리"/.test(csv.split('\r\n')[0])&&/SUMMARY:\[상급\] /.test(ics)&&/SUMMARY:\[하급\] /.test(ics),'');
 await p.click('#btnShare'); await p.waitForTimeout(150); const url=await p.inputValue('#shareLink'); await p.click('#shareClose');
 const q=await fresh(b); await q.goto(FILE+url.slice(url.indexOf('#'))); await q.waitForTimeout(400);
 const sh=await q.evaluate(()=>({mode:document.body.classList.contains('shared-mode'),two:[...document.querySelectorAll('#shCal .cell')].filter(c=>c.querySelectorAll('.slot-line').length===2).length,tag:(document.querySelector('#shCal .slot-tag')||{}).textContent}));
 log('AH9 QR(v2) 공유받은 화면: 평일 칸에 2명·슬롯 이름',sh.mode&&sh.two>=15&&sh.tag==='상급',`${sh.two}칸`);
 const doc=await p.evaluate(()=>buildPrintDoc(false));
 log('AH10 출력물: 슬롯 꼬리표',/class="ps-slot">상급</.test(doc),'');
 // 사전 점검: 레벨을 모두 끈 슬롯
 for(const l of [3,4]) await p.click(`[data-slot-row="2"][data-slot="1"][data-lv="${l}"]`);
 await p.waitForTimeout(600);
 log('AH11 사전 점검: 레벨 없는 슬롯 경고',/레벨을 하나 이상/.test(await p.textContent('#precheck')),'');
 await p.click('#slotReset'); await p.waitForTimeout(500);
 log('AH12 초기화 → 매일 1명·모든 레벨(이름은 유지)',await p.evaluate(()=>JSON.stringify(buildCfg().slots.pat)===JSON.stringify(Array(8).fill([15]))&&buildCfg().slots.names[0]==='상급'),'');
 errsOK(p,'AH'); errsOK(q,'AH-q'); await q.context().close(); await p.context().close();}

// AI. v1.26: 미국 사용자 — 미국 연방 공휴일(대체 휴일), Letter 용지, ACGME 근무시간 점검
{const p=await fresh(b,{locale:'en-US',init:()=>localStorage.setItem('dfiDuty:welcomeDone','1')}); await p.waitForTimeout(300);
 const d0=await p.evaluate(()=>({c:holCountry(),paper:document.querySelector('#poPaper').value,acg:state.settings.acgme.on,sel:document.querySelector('#holCountry').value}));
 log('AI1 미국 지역(en-US) 기본값: 미국 공휴일·Letter·ACGME 켬',d0.c==='US'&&d0.sel==='US'&&d0.paper==='Letter'&&d0.acg,JSON.stringify(d0));
 const hol=await p.evaluate(()=>{const g=(y,m)=>(builtinHolidays(y,m)||[]).map(x=>x[0]+(x[2]?'*':'')).join(',');return [g(2026,7),g(2026,11),g(2027,6),g(2027,7),g(2027,12),g(2027,1),holName(2026,7,3)];});
 log('AI2 연방 공휴일·대체 휴일(토→금, 일→월, 다음 해 1/1 → 12/31)',hol[0]==='3*,4'&&hol[1]==='11,26'&&hol[2]==='18*,19'&&hol[3]==='4,5*'&&hol[4]==='24*,25,31*'&&hol[5]==='1,18'&&hol[6]==='Independence Day (observed)',hol.join(' | '));
 await p.selectOption('#ym','2026-11'); await p.waitForTimeout(200);
 log('AI3 달 바꾸면 미국 공휴일 자동 입력(11월: 11, 26)',(await p.inputValue('#holidays'))==='11, 26',await p.inputValue('#holidays'));
 await p.click('#btnSample'); await p.waitForTimeout(300); await gen(p);
 const r=await p.evaluate(()=>{const R=state.result,E=acgOf(R);let q=0,b2=0;
   const P=R.cfg.people;P.forEach((x,i)=>{if(x.level<2)return;const c=[];for(let d=1;d<=R.cal.N;d++)if(R.duty[d].includes(i)||R.assist[d].includes(i))c.push(d);
     for(let k=1;k<c.length;k++)if(c[k]-c[k-1]===1)b2++;for(let a=1;a+27<=R.cal.N;a++){const n=c.filter(d=>d>=a&&d<a+28).length;if(n>9)q++;}});
   return {card:!document.querySelector('#acgCard').classList.contains('hidden'),rows:document.querySelectorAll('#acgBody tr').length,viol:E.viol,q,b2,badge:document.querySelector('.cand-acg')?.textContent};});
 log('AI4 생성: 원내 당직 28일 9회 이하·연속 당직 없음, 결과 카드·후보 표시',r.card&&r.rows>1&&r.q===0&&r.b2===0&&/ACGME/.test(r.badge||''),JSON.stringify(r));
 const doc=await p.evaluate(()=>buildPrintDoc(false));
 log('AI5 출력: Letter 용지·1장 맞춤 261mm·ACGME 한 줄',/size:letter portrait/.test(doc)&&/data-fit="261"/.test(doc)&&/ACGME check \(estimated\)/.test(doc),'');
 await p.selectOption('#poPaper','A4'); const doc2=await p.evaluate(()=>buildPrintDoc(false));
 log('AI6 A4로 바꾸면 A4 양식(선택 저장)',/size:A4 portrait/.test(doc2)&&/data-fit="279"/.test(doc2)&&await p.evaluate(()=>localStorage.getItem('dfiDuty:paper'))==='A4','');
 // 사전 점검: 28시간 초과 → 오류, 뉴욕주 27시간
 await p.click('#acgFold > summary'); await p.fill('#acgShift','30'); await p.waitForTimeout(600);
 log('AI7 사전 점검: 28시간 초과 오류',/may not exceed 24 h \+ up to 4 h/.test(await p.textContent('#precheck')),'');
 await p.fill('#acgShift','28'); await p.check('#acgNY'); await p.waitForTimeout(600);
 log('AI8 뉴욕주 405: 28시간 → 27시간 초과 오류',/New York 405/.test(await p.textContent('#precheck')),'');
 await p.fill('#acgShift','24'); await p.waitForTimeout(300); await gen(p);
 log('AI9 뉴욕주 405 켜면 "휴무 없는 주" 열',/Weeks without a day off/.test(await p.textContent('#acgBody')),'');
 // 수동 교체 뒤 다시 계산: 같은 사람을 연속 이틀에 넣으면 연속 당직 위반
 const bb=await p.evaluate(()=>{const R=state.result;const i=R.cfg.people.findIndex(x=>x.level===2);R.duty[10][0]=i;R.duty[11][0]=i;R.assist[10][0]=-1;R.assist[11][0]=-1;renderResults();return acgOf(R).list.find(x=>x.i===i).b2b;});
 log('AI10 수동 교체 뒤 재점검: 연속 당직 표시',bb.includes(10)&&/10~11/.test(await p.textContent('#acgBody')),JSON.stringify(bb));
 // 끄면 카드 숨김·엔진 제약 없음
 await p.uncheck('#acgOn'); await p.waitForTimeout(300); await gen(p);
 log('AI11 ACGME 끄면 결과 카드 숨김',await p.evaluate(()=>document.querySelector('#acgCard').classList.contains('hidden')&&!state.result.cfg.acgme),'');
 // 국가 선택: 사용 안 함 → 공휴일 비움, 한국 → 한국 공휴일
 await p.selectOption('#ym','2026-12'); await p.selectOption('#holCountry',''); await p.waitForTimeout(200);
 const h0=await p.inputValue('#holidays'); await p.selectOption('#holCountry','KR'); await p.waitForTimeout(200);
 log('AI12 내장 공휴일 국가 바꾸기(없음 → 한국)',h0===''&&(await p.inputValue('#holidays'))==='25',h0+' → '+await p.inputValue('#holidays'));
 errsOK(p,'AI'); await p.context().close();}
// AI13: 한국어 사용자는 그대로 (한국 공휴일·A4·ACGME 끔)
{const p=await fresh(b); await p.waitForTimeout(300);
 const d=await p.evaluate(()=>({c:holCountry(),paper:document.querySelector('#poPaper').value,acg:state.settings.acgme.on}));
 log('AI13 한국 사용자 기본값 유지(한국 공휴일·A4·ACGME 끔)',d.c==='KR'&&d.paper==='A4'&&!d.acg,JSON.stringify(d)); errsOK(p,'AI13'); await p.context().close();}

// AJ. v1.27: 검색 노출 — 언어별 주소·canonical·제목, 구조화 데이터, 앱 소개
{const p=await fresh(b,{locale:'ko-KR'}); await p.goto(FILE+'?lang=ja'); await p.waitForTimeout(300);
 const held=await p.evaluate(()=>({lang:LANG,canon:document.querySelector('link[rel=canonical]').href}));
 log('AJ0 보류한 언어 주소(?lang=ja)는 무시: 브라우저 언어(ko)·canonical도 ja 아님',held.lang==='ko'&&!/lang=ja/.test(held.canon),JSON.stringify(held));
 await p.goto(FILE+'?lang=en'); await p.waitForTimeout(400);
 const r=await p.evaluate(()=>({lang:LANG,canon:document.querySelector('link[rel=canonical]').href,title:document.title,
   hl:document.querySelectorAll('link[rel=alternate][hreflang]').length,ld:(()=>{try{return JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent).map(x=>x['@type']).join(',');}catch(e){return 'ERR';}})()}));
 log('AJ1 ?lang=en: 영어 화면·canonical·언어별 제목·hreflang 3개',r.lang==='en'&&/\?lang=en$/.test(r.canon)&&!/[가-힣]/.test(r.title)&&r.hl===3,JSON.stringify(r).slice(0,160));
 log('AJ2 구조화 데이터(앱·FAQ·영상 2) 파싱',r.ld==='WebApplication,FAQPage,VideoObject,VideoObject',r.ld);
 const vis=await p.evaluate(()=>{const s=document.querySelector('#aboutApp');s.querySelector('details').open=true;return [s.innerText.includes('Duty Roster Generator'),/[가-힣]/.test(s.innerText),s.querySelector('div[lang=ko]').textContent.length>100];});
 log('AJ3 앱 소개: 영어 화면에서는 영어만 보이고 한국어는 문서에만 있음',vis[0]&&!vis[1]&&vis[2],JSON.stringify(vis));
 errsOK(p,'AJ'); await p.context().close();}

// ===== AK. v1.30 화면 틀: 탭 · 하단 바 · 명단 목록 · 근무자 창 · 맞바꾸기 모드 (기본 화면으로 검사) =====
{const p=await fresh(b,{ui:'new',vp:{width:1280,height:800}});
 const vis=()=>p.evaluate(()=>({lay:document.body.classList.contains('lay-tabs'),tab:document.body.dataset.tab,
   panes:[...document.querySelectorAll('main>[data-pane]')].filter(e=>e.offsetParent).map(e=>e.id).join(','),bar:!!document.querySelector('#abGen').offsetParent}));
 const v0=await vis();
 log('AK1 기본은 탭 화면 · 근무자 탭 · 하단 바',v0.lay&&v0.tab==='people'&&v0.panes==='rosterCard'&&v0.bar,JSON.stringify(v0));
 await p.click('#wClose'); await p.click('#rosterList [data-empty="sample"]'); await p.waitForTimeout(300);
 const rows=await p.locator('#rosterList .pl-row').count(), n=await p.textContent('#tabPeopleN');
 // 근무자 창: 달력에서 제외일 지정 · 요일 · 이름 · 고급
 await p.click('[data-plopen="1"]'); await p.waitForSelector('#psDlg[open]');
 await p.click('[data-psmode="avoid"]'); await p.click('[data-psd="7"]'); await p.click('[data-psmode="wish"]'); await p.click('[data-psd="9"]');
 await p.click('[data-psdow="exDow"][data-k="3"]'); await p.click('[data-psdow="wishDow"][data-k="3"]'); await p.waitForTimeout(100);
 await p.fill('#psName','Emma2'); await p.selectOption('#psDlg [data-psf="level"]','1');
 await p.click('#psDlg .ps-adv>summary'); await p.fill('#psDlg [data-psf="max"]','4');
 const ps=await p.evaluate(()=>{const P=state.people[1];return {name:P.name,lv:P.level,max:P.max,avoid:P.avoid,wish:P.wish,ex:P.exDow[3],wd:P.wishDow[3],
   row:document.querySelectorAll('#rosterList .pl-row')[1].innerText.replace(/\s+/g,' '),tbl:document.querySelector('#roster input[data-i="1"][data-f="avoid"]').value}});
 log('AK2 근무자 창: 달력·요일·이름·레벨·월 최대 → 목록과 표에 반영',rows===12&&n==='12'&&ps.name==='Emma2'&&ps.lv===1&&ps.max==='4'&&/7/.test(ps.avoid)&&/9/.test(ps.wish)&&ps.ex===0&&ps.wd===1&&/Emma2/.test(ps.row)&&ps.tbl===ps.avoid,JSON.stringify(ps));
 await p.click('#psDlg [data-ps="next"]'); const nx=await p.inputValue('#psName');
 await p.click('#psDlg [data-ps="add"]'); await p.fill('#psName','새사람'); await p.click('#psDlg .ps-foot [data-ps="close"]');
 const added=await p.evaluate(()=>[state.people.length,state.people[12].name,document.querySelector('#psDlg').open]);
 await p.click('[data-plopen="12"]'); await p.click('#psDlg [data-ps="del"]'); await p.waitForTimeout(150);
 const del=await p.evaluate(()=>[state.people.length,!document.querySelector('#undoBar').classList.contains('hidden')]);
 await p.click('#undoBtn'); const undone=await p.evaluate(()=>state.people.length);
 await p.click('[data-plopen="12"]'); await p.click('#psDlg [data-ps="del"]'); await p.waitForTimeout(150);
 log('AK3 근무자 창: 다음 사람 · 추가 · 삭제와 되돌리기',nx==='Liam'&&added[0]===13&&added[1]==='새사람'&&!added[2]&&del[0]===12&&del[1]&&undone===13,JSON.stringify({nx,added,del,undone}));
 // 목록에서 끌어서 순서 바꾸기
 await p.evaluate(()=>scrollTo(0,0));
 const bf=await p.evaluate(()=>state.people.slice(0,3).map(x=>x.name));
 const h0=await p.locator('#rosterList .drag-h').first().boundingBox(), r2=await p.locator('#rosterList .pl-row').nth(2).boundingBox();
 await p.mouse.move(h0.x+h0.width/2,h0.y+h0.height/2); await p.mouse.down(); await p.mouse.move(h0.x+5,r2.y+r2.height*0.6,{steps:8}); await p.mouse.move(h0.x+5,r2.y+r2.height*0.8,{steps:2}); await p.mouse.up();
 const af=await p.evaluate(()=>state.people.slice(0,3).map(x=>x.name));
 log('AK4 목록에서 끌어서 순서 바꾸기',JSON.stringify(af)===JSON.stringify([bf[1],bf[2],bf[0]]),af.join(','));
 // 탭 이동 · 요약 칩 · 하단 바 생성
 await p.click('#tabs [data-tab="month"]'); const v1=await vis();
 await p.click('#abGen'); await p.waitForFunction(()=>state.result&&!document.querySelector('#btnGenerate').disabled,null,{timeout:120000}); await p.waitForTimeout(900); await closeDiag(p);
 const v2=await vis(), g=await p.evaluate(()=>({calTop:Math.round(document.querySelector('#cal').getBoundingClientRect().top),vh:innerHeight,chips:document.querySelectorAll('#genSum button').length,
   pr:!!document.querySelector('#abPrint').offsetParent,sh:!!document.querySelector('#abShare').offsetParent,gen:document.querySelector('#abGen').textContent,det:document.querySelector('#runDet').open}));
 log('AK5 하단 바로 생성 → 당직표 탭 · 달력이 첫 화면에 · 출력/공유 버튼',v1.panes==='ctrlCard'&&v2.tab==='sched'&&/results/.test(v2.panes)&&g.calTop<g.vh&&g.chips===4&&g.pr&&g.sh&&/다시 생성/.test(g.gen)&&!g.det,JSON.stringify({v1,v2,g}));
 await p.click('#genSum [data-go="people"]'); const v3=await vis(); await p.click('#tabs [data-tab="sched"]');
 // 맞바꾸기 모드: 두 날을 차례로
 const b0=await p.evaluate(()=>[state.result.duty[5][0],state.result.duty[6][0],state.hl]);
 await p.click('#btnSwapMode'); await p.click('#cal .cell[data-day="5"] .duty-name'); const pick=await p.locator('#cal .cell.swap-pick').count();
 await p.click('#cal .cell[data-day="6"] .duty-name'); await p.waitForTimeout(150);
 const b1=await p.evaluate(()=>[state.result.duty[5][0],state.result.duty[6][0],state.hl,state.result.edited.size,document.querySelector('#btnSwapMode').getAttribute('aria-pressed')]);
 await p.click('#btnSwapMode'); await p.click('#cal .cell[data-day="5"] .duty-name'); const hl=await p.evaluate(()=>state.hl);
 log('AK6 맞바꾸기 모드: 두 날을 차례로 눌러 교체(끄면 이름 강조로 돌아감)',v3.tab==='people'&&pick===1&&b1[0]===b0[1]&&b1[1]===b0[0]&&b1[2]===b0[2]&&b1[3]===2&&b1[4]==='true'&&hl===b1[0],JSON.stringify({b0,b1,hl}));
 // 한 화면에 모두 보기 · 표 보기 → 새로 고침 뒤에도 유지
 await p.click('#btnLayout'); const v4=await vis(); await p.click('[data-rosview="table"]');
 const tv=await p.evaluate(()=>[!!document.querySelector('#rosterWrap').offsetParent,!!document.querySelector('#rosterList').offsetParent,document.querySelector('#runDet').open]);
 await p.waitForTimeout(600); await p.reload(); await p.waitForTimeout(400); const v5=await vis(), tv2=await p.evaluate(()=>document.body.classList.contains('ros-table'));
 log('AK7 한 화면에 모두 보기 · 표(빠른 입력) 전환과 저장',!v4.lay&&/ctrlCard,rosterCard,genCard/.test(v4.panes)&&!v4.bar&&tv[0]&&!tv[1]&&tv[2]&&!v5.lay&&tv2,JSON.stringify({v4,tv,v5,tv2}));
 errsOK(p,'AK'); await p.context().close();}
// 휴대폰 폭: 가로 넘침 없음 · 누르는 대상 크기 · 글자 크기 · 시트
{const p=await fresh(b,{ui:'new',vp:{width:390,height:844}});
 await p.click('#wClose'); await p.click('#rosterList [data-empty="sample"]'); await p.waitForTimeout(300);
 const meas=()=>p.evaluate(()=>{const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
   const T=[...document.querySelectorAll('button,select,input[type=text],input[type=number]')].filter(vis).filter(e=>!e.matches('.nm-btn,.edit-btn,.ign-btn,.link,.badge,.help-btn,.w-close,.gen-sum button'));
   const small=[...document.querySelectorAll('main *, .tabs *, .actbar *')].filter(vis).filter(e=>e.childNodes.length&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<12&&!e.closest('svg'));
   return {h:document.documentElement.scrollHeight,over:document.documentElement.scrollWidth>innerWidth,under:T.filter(e=>e.getBoundingClientRect().height<40).map(e=>e.id||e.className||e.textContent).slice(0,5),nT:T.length,small:small.map(e=>e.className||e.tagName).slice(0,5)}});
 const mP=await meas(), rowH=await p.evaluate(()=>document.querySelector('.pl-row').offsetHeight), genTop=await p.evaluate(()=>document.querySelector('#abGen').getBoundingClientRect().bottom<=innerHeight);
 await p.click('[data-plopen="0"]'); const sheet=await p.evaluate(()=>{const r=document.querySelector('#psDlg').getBoundingClientRect();return [Math.round(r.width),Math.round(innerHeight-r.bottom)]}); await p.click('#psDlg .ps-foot [data-ps="close"]');
 await p.click('#tabs [data-tab="month"]'); const mM=await meas();
 await p.click('#abGen'); await p.waitForFunction(()=>state.result&&!document.querySelector('#btnGenerate').disabled,null,{timeout:120000}); await p.waitForTimeout(900); await closeDiag(p);
 const mS=await meas();
 log('AK8 휴대폰: 가로 넘침 없음 · 생성 버튼이 늘 화면 안 · 한 사람 한 줄',!mP.over&&!mM.over&&!mS.over&&genTop&&rowH<=80&&mP.h<2600,JSON.stringify({h:[mP.h,mM.h,mS.h],rowH}));
 log('AK9 휴대폰: 누르는 대상 40px 이상 · 글자 12px 이상 · 창은 아래 시트',!mP.under.length&&!mM.under.length&&!mS.under.length&&!mP.small.length&&!mM.small.length&&!mS.small.length&&sheet[0]===390&&sheet[1]===0,JSON.stringify({u:[mP.under,mM.under,mS.under],s:[mP.small,mM.small,mS.small],sheet}));
 // 영어: 새 화면에 한글 없음
 await p.selectOption('#langSelect','en'); await p.waitForTimeout(300); await p.click('#tabs [data-tab="people"]'); await p.click('[data-plopen="0"]');
 const ja=await p.evaluate(()=>[...document.querySelectorAll('#tabs,#actbar,#rosterCard .ros-bar,#rosterList,#psDlg,#genSum')].map(e=>e.innerText+' '+[...e.querySelectorAll('[title],[aria-label],[placeholder]')].map(x=>(x.title||'')+(x.getAttribute('aria-label')||'')+(x.placeholder||'')).join(' ')).join(' '));
 const hg=(ja.match(/[가-힣]+/g)||[]);
 log('AK10 영어: 탭·하단 바·명단 목록·근무자 창에 한글 없음',hg.length===0,hg.slice(0,8).join(','));
 errsOK(p,'AK'); await p.context().close();}

// AL. 여러 달 공정성(v1.36): 기록 저장 → 다음 달 보정 · 끄기 · 새로 고침 유지 · 기록 삭제
{const p=await fresh(b);
 const setMonth=(m,dmax)=>p.evaluate(([m,dmax])=>{Object.assign(state.settings,{year:2026,month:m,holidays:builtinStr(2026,m),restW:1,restH:1,minDFI:75});
   state.people=['A','B','C','D','E','F'].map(n=>Object.assign(blankPerson(),{name:n,level:2,max:n==='D'?dmax:''}));renderAll();scheduleSave();},[m,dmax]);
 await setMonth(8,'3'); await p.waitForTimeout(450);
 const s0=await p.textContent('#carrySum'); await gen(p); await p.click('#btnCarrySave'); await p.waitForTimeout(200);
 const h=await p.evaluate(()=>state.history.map(x=>[x.ym,x.r.length,x.r[3][1],x.r[3][2]]));
 log('AL1 이 달 기록 저장: 사람별 근무수·기대값',/아직 기록이 없습니다/.test(s0)&&h.length===1&&h[0][0]==='2026-08'&&h[0][1]===6&&h[0][2]<=3&&h[0][3]>4,JSON.stringify(h));
 await setMonth(9,''); await p.waitForTimeout(450);
 const c=await p.evaluate(()=>{const k=buildCfg().carry;return k&&{w:k.work,sum:k.work.reduce((a,b)=>a+b,0),m:k.months}});
 const s1=await p.textContent('#carrySum');
 log('AL2 다음 달 보정: 덜 선 사람 +2 한도 · 합 0 · 안내 문구',c&&c.w[3]>1.5&&c.w[3]<=2.1&&Math.abs(c.sum)<0.05&&c.m.join()==='2026-08'&&/2026-08/.test(s1),JSON.stringify({c,s1}));
 await gen(p); const st=await p.evaluate(()=>{const x=getStats(state.result)[3];return [x.total,+x.exp.toFixed(2),+x.exp0.toFixed(2),/이전 달 보정 포함/.test(metricText(state.result.dfi.metrics[0]).detail)]});
 log('AL3 보정이 배정·기대값·DFI에 반영',st[0]>=6&&st[1]>st[2]+1.5&&st[3],JSON.stringify(st));
 await p.click('#carryOn'); const off=await p.evaluate(()=>[buildCfg().carry,state.settings.carry]); await p.click('#carryOn');
 await p.waitForTimeout(500); await p.reload(); await p.waitForTimeout(500); await classic(p);
 const kept=await p.evaluate(()=>[state.history.length,state.settings.carry,!!serialize().h]);
 log('AL4 끄기 · 새로 고침 뒤 기록 유지',off[0]===null&&off[1]===false&&kept[0]===1&&kept[1]===true&&kept[2],JSON.stringify({off,kept}));
 await p.evaluate(()=>{if(typeof setTab==='function')setTab('month');}); await p.click('#btnCarryView'); await p.waitForTimeout(150);
 const rows=await p.locator('#diagBody .carry-tbl tbody tr').count();
 await p.click('#diagBody [data-carry-del="2026-08"]'); await p.click('#askYes'); await p.waitForTimeout(200);
 const after=await p.evaluate(()=>[state.history.length,buildCfg().carry]); await closeDiag(p);
 log('AL5 기록 보기 표 · 달 기록 삭제',rows===6&&after[0]===0&&after[1]===null,JSON.stringify({rows,after}));
 errsOK(p,'AL'); await p.context().close();}

await b.close();
const f=results.filter(r=>!r.ok); console.log(`\n총 ${results.length}건 · 통과 ${results.length-f.length} · 실패 ${f.length}`);
})();
