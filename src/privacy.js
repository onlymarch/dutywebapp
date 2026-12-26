// 개인정보 처리방침 (한국어 + 영어). 문구를 바꾸면 시행일도 바꿉니다.
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
module.exports = (config) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>개인정보 처리방침 · 당직배정 웹앱 팀 모드</title>
<style>body{font:15px/1.7 system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#1f2937}
h1{font-size:1.4em}h2{font-size:1.1em;margin-top:1.6em}table{border-collapse:collapse;width:100%}td,th{border:1px solid #d1d5db;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f3f4f6}.muted{color:#6b7280}</style></head><body>
<p><a href="/">← 앱으로</a></p>
<h1>개인정보 처리방침 (팀 모드)</h1>
<p class="muted">시행일 2026-12-26 · 대상 주소 duty.onlymarch.net</p>
<p>당직배정 웹앱을 로그인하지 않고 쓰는 <b>로컬 모드</b>는 서버에 아무것도 저장하지 않습니다(명단과 설정은 사용하는 브라우저에만 저장). 이 문서는 로그인해서 쓰는 <b>팀 모드</b>에만 해당합니다.</p>
<h2>1. 수집하는 항목과 목적</h2>
<table><tr><th>항목</th><th>목적</th><th>보관 기간</th></tr>
<tr><td>로그인 계정 식별자(카카오 회원번호 또는 구글 계정 번호), 로그인 서비스 이름에서 받은 별명</td><td>본인 확인과 로그인 유지</td><td rowspan="4">탈퇴하거나 ${config.inactiveDays}일 동안 접속하지 않을 때까지. 그때 바로 지웁니다(백업에는 최대 14일 남음). 마지막 치프가 지워지면 가장 최근에 접속한 구성원이 치프를 이어받고, 구성원이 아무도 남지 않은 소속은 함께 지웁니다.</td></tr>
<tr><td>소속 이름, 소속에서 쓰는 이름, 치프가 등록한 구성원 명단(이름·레벨·가중치·월 최대·신청 한도), 가입 신청 메모, 역할(치프·구성원)</td><td>소속 가입과 승인. 소속 이름은 로그인한 사용자가 [소속 찾아 가입]에서 검색할 수 있습니다(치프가 끌 수 있음).</td></tr>
<tr><td>월별 휴무 희망일·당직 희망일·메모</td><td>당직표 작성</td></tr>
<tr><td>치프가 저장한 명단·설정, 확정한 당직표</td><td>당직표 작성과 공유</td></tr>
<tr><td>활동 기록(가입 승인, 확정 등 작업 이름과 시각)</td><td>분쟁 확인</td><td>소속이 지워질 때까지. 탈퇴한 사람의 기록은 이름 없이 남습니다.</td></tr>
</table>
<p>이메일, 전화번호, 프로필 사진, 주민등록번호는 받지 않습니다. 건강 정보 등 민감정보를 입력하지 마십시오(메모 칸 포함).</p>
<h2>2. 제3자 제공과 처리 위탁</h2>
<p>제3자에게 제공하지 않습니다. 서버는 Amazon Web Services(Lightsail)에 있습니다. 로그인할 때 카카오 또는 구글이 본인 확인을 처리합니다. </p>
<p><b>방문 통계</b>: 로그인한 뒤에는 방문 통계를 쓰지 않습니다. 로그인하지 않은 화면에서만 쿠키를 쓰지 않는 익명 집계 서비스(GoatCounter)로 방문 수와 기능 사용 횟수를 셉니다. 보내는 것은 화면 경로와 기능 이름뿐이며, 이름·명단·당직표·초대 코드는 보내지 않습니다.</p>
<h2>3. 이용자의 권리</h2>
<p>앱의 [팀] 화면에서 언제든 소속을 나가거나 탈퇴할 수 있습니다. 탈퇴하면 계정, 신청, 소속 기록이 지워집니다. 열람·정정·삭제 요청은 아래로 연락하십시오.</p>
<h2>4. 안전성 확보 조치</h2>
<p>HTTPS 암호화, 로그인 토큰의 해시 저장, 권한 검사(치프만 전원 신청 열람), 매일 백업(14일 보관), 서버 접근 제한을 적용합니다.</p>
<h2>5. 문의</h2>
<p>개인정보 보호 책임자: 운영자 · <a href="mailto:${esc(config.contact)}">${esc(config.contact)}</a></p>
<hr><h1 lang="en">Privacy Policy (Team mode)</h1>
<p lang="en">Used without logging in (local mode), the app stores nothing on a server. In team mode (after login) we store: your login ID from Kakao or Google and its nickname; organizations, the name you use in them, your role; your monthly day-off and call requests with notes; rosters and published schedules saved by chiefs; and an action log. We do not collect email, phone numbers or photos, and do not share data with third parties. Visit statistics are off once you log in; before login only anonymous, cookie-free counts of visits and feature use (GoatCounter) are collected, without names, rosters, schedules or invite codes. The server runs on AWS Lightsail. You can leave an organization or delete your account at any time in the Team panel; deletion removes your data immediately. Accounts not used for ${config.inactiveDays} days are deleted automatically with their data. Contact: <a href="mailto:${esc(config.contact)}">${esc(config.contact)}</a>.</p>
</body></html>`;
