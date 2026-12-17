// 가이드 영상용 실제 앱 화면 캡처 (영어·한국어).
// 사용: node promo/guide-capture.js   → promo/guide/<en|ko>/*.png + manifest.json
// 화면: 뷰포트 1600×900 × 배율 1.2 = 1920×1080 (영상 한 프레임 크기 그대로).
// manifest.json에는 각 화면에서 커서가 가리킬 요소의 위치(영상 픽셀 좌표)를 기록합니다.
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const APP='file://'+path.resolve(__dirname,'..','index.html'), S=1.2;
(async()=>{const b=await chromium.launch();
for(const lang of ['en','ko']){
  const dir=path.join(__dirname,'guide',lang);fs.mkdirSync(dir,{recursive:true});
  const ctx=await b.newContext({viewport:{width:1600,height:900},deviceScaleFactor:S,locale:lang==='en'?'en-US':'ko-KR'});
  await ctx.addInitScript(()=>{try{localStorage.setItem('dfiDuty:welcomeDone','1')}catch(e){}});   // 첫 방문 안내 띠 없이 촬영
  const p=await ctx.newPage();await p.goto(APP);await p.selectOption('#langSelect',lang);
  await p.addStyleTag({content:'.toast{display:none!important}*{scroll-behavior:auto!important}main{padding-bottom:560px!important}'});   // 아래 여백: 맨 아래 카드도 화면 가운데로 스크롤 가능
  const M={};
  // 요소 위치(영상 픽셀). 화면 밖이면 null
  const rect=async sel=>{const r=await p.evaluate(s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height];},sel);return r&&r.map(v=>Math.round(v*S));};
  const center=async(sel,block='center')=>{await p.evaluate(([s,bl])=>{const e=document.querySelector(s);const y=e.getBoundingClientRect().top+scrollY;
      scrollTo(0,bl==='top'?y-70:y-innerHeight/2+e.getBoundingClientRect().height/2);},[sel,block]);await p.waitForTimeout(150);};
  const shot=async(name,targets)=>{await p.screenshot({path:path.join(dir,name+'.png')});const t={};for(const [k,s] of Object.entries(targets))t[k]=await rect(s);M[name]=t;};
  // 영어 화면은 내장 공휴일이 없으므로 직접 입력한 모습(크리스마스)으로 촬영
  const hol=async()=>{if(lang!=='ko'){await p.fill('#holidays','25');await p.waitForTimeout(500);}};
  const tab=async n=>{await p.click(`#tabs [data-tab="${n}"]`);await p.waitForTimeout(150);};   // v1.30: 탭 화면
  const gen=async()=>{await p.click('#abGen');await p.waitForFunction(()=>!document.querySelector('#btnGenerate').disabled,null,{timeout:60000});await p.waitForTimeout(400);if(await p.$('#diagDialog[open]'))await p.click('#diagClose');};

  // ① 설정 (샘플을 불러온 깨끗한 상태)
  await p.click('#btnSample');await p.waitForTimeout(700);await tab('month');await hol();
  await p.evaluate(()=>{const el=document.querySelector('#minDFI');el.value='70';el.dispatchEvent(new Event('input'));});await p.waitForTimeout(500);
  await center('#ctrlCard','top');
  await shot('s1',{ym:'#ym',holidays:'#holidays',miniCal:'#miniCal',restW:'.sg-rule',minDFI:'.sg-gen'});
  // ①-2 하루 당직 인원·레벨: 펼쳐서 예시 설정(월~금 2명) → 촬영 → 기본값으로 되돌리고 접음(결과는 하루 1명 기준)
  await p.click('#slotFold > summary');await p.selectOption('[data-slot-n="1"]','2');
  for(const l of [3,4]) await p.click(`[data-slot-row="1"][data-slot="0"][data-lv="${l}"]`);
  for(const l of [1,2]) await p.click(`[data-slot-row="1"][data-slot="1"][data-lv="${l}"]`);
  await p.click('#slotCopyWk');await p.fill('[data-slot-name="0"]',lang==='ko'?'상급':'Senior');await p.fill('[data-slot-name="1"]',lang==='ko'?'하급':'Junior');
  await p.mouse.move(5,5);await p.waitForTimeout(300);await center('.sg-slots');
  await shot('s1b',{fold:'#slotFold > summary',tbl:'#slotTbl',mon:'[data-slot-n="1"]',lv:'#slotTbl tbody tr:nth-child(1) td:nth-child(3)'});
  await p.click('#slotReset');await p.fill('[data-slot-name="0"]','');await p.fill('[data-slot-name="1"]','');await p.click('#slotFold > summary');await p.waitForTimeout(500);
  // ② 근무자: 목록 → 사람을 누르면 근무자 창 → 달력에서 날짜 고르기
  await tab('people');await center('#btnSample');
  await shot('s2z',{sample:'#btnSample',add:'#btnAddRow',table:'#rosterList'});
  const row='#rosterList .pl-row:nth-child(2) .pl-main';
  await center(row);
  await shot('s2a',{sample:'#btnSample',add:'#btnAddRow',avail:row,wishDow:row,dp:row});
  await p.click(row);await p.waitForSelector('#psDlg[open]');
  await p.click('#psDlg [data-psdow="wishDow"][data-k="3"]');await p.mouse.move(5,5);await p.waitForTimeout(200);
  await shot('s2b',{avail:'#psDlg .ps-grid',wishDow:'#psDlg .ps-dowrow .dow'});
  M.s2a.dp=await rect('#psDlg [data-psmode="avoid"]');   // 근무자 창 안의 [제외일] 버튼(창이 열린 뒤 커서가 누를 곳)
  await p.click('#psDlg [data-psd="12"]');await p.click('#psDlg [data-psmode="avoid"]');await p.click('#psDlg [data-psd="25"]');
  await p.mouse.move(5,5);await p.waitForTimeout(150);
  await shot('s2c',{dp:'#psDlg',dpbtn:'#psDlg [data-psmode="avoid"]',day:'#psDlg [data-psd="25"]'});
  await p.click('#psDlg .ps-foot [data-ps="close"]');
  // 입력 원상 복구 (생성 결과가 샘플 기준이 되도록)
  await p.click('#btnSample');await p.click('#askYes');await p.waitForTimeout(700);await tab('month');await hol();
  await p.evaluate(()=>{const el=document.querySelector('#minDFI');el.value='70';el.dispatchEvent(new Event('input'));});await p.waitForTimeout(500);
  // ③ 생성
  await tab('sched');await center('#genCard','top');
  // 하단 고정 바는 영상의 자막 띠에 가려지므로 이 장면에서만 자막 띠 바로 위로 올려서 찍습니다(실제 앱에서는 화면 맨 아래).
  await p.evaluate(()=>{document.querySelector('#actbar').style.bottom='215px';});
  await shot('s3a',{precheck:'#precheck',gen:'#abGen'});
  await p.evaluate(()=>{document.querySelector('#actbar').style.bottom='';});
  await gen();await p.evaluate(()=>{document.querySelector('#runDet').open=true;});await center('#genCard','top');
  await shot('s3b',{prog:'#progText',tiles:'.run-tiles',chart:'.run-chart'});
  await p.evaluate(()=>{document.querySelector('#runDet').open=false;});
  // ④ 결과
  await center('.cand-section','top');
  await shot('s4a',{cand2:'[data-cand="1"]',cand1:'[data-cand="0"]'});
  await center('.cal-row','top');
  const nameSel=await p.evaluate(()=>{const n=[...document.querySelectorAll('#cal .duty-name')].find(x=>x.textContent==='Sophia');return n?`#cal [data-day="${n.closest('.cell').dataset.day}"] .duty-name`:'#cal .duty-name';});
  await shot('s4b0',{name:nameSel});
  await p.click(nameSel);await p.mouse.move(5,5);await p.waitForTimeout(200);
  await shot('s4b',{name:nameSel,hl:'#hlInfo'});
  await p.click('#cal [data-edit="10"]');await p.waitForTimeout(200);
  await shot('s4c',{dialog:'#editDialog',duty:'#editDuty'});
  const edit=await rect('#cal [data-edit="10"]');M.s4c.editbtn=edit;   // 대화상자 뒤 ✎ 위치(열기 전 커서 목표)
  await p.click('#editCancel');await p.waitForTimeout(150);
  await p.hover('#gauges .gauge:nth-child(1)');await p.waitForTimeout(250);
  await shot('s4d',{gauge:'#gauges .gauge:nth-child(1)',tip:'#tip',score:'#dfiTotal'});
  await p.mouse.move(5,5);
  // ⑤ 출력·저장
  await center('#outCard');
  await shot('s5a',{print:'#btnPrint',csv:'#btnCSV',json:'#btnExportJSON',opts:'#poStats'});
  const html=await p.evaluate(()=>buildPrintDoc(false));
  const q=await b.newPage({viewport:{width:820,height:1160},deviceScaleFactor:1.6});await q.setContent(html);await q.waitForTimeout(300);
  await (await q.$('.page')).screenshot({path:path.join(dir,'print.png')});await q.close();
  fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(M,null,1));
  await ctx.close();console.log(lang,'ok',Object.keys(M).join(' '));
}
await b.close();})();
