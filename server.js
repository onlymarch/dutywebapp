// dutyteam — 당직배정 웹앱 팀 모드 서버 (duty.onlymarch.net, 127.0.0.1:3300)
const fs = require('fs');
const path = require('path');
const config = require('./src/config');
const { open, migrate } = require('./src/db');
const { createApp } = require('./src/app');
const { purgeInactive } = require('./src/purge');

try { // 배포 번들의 RELEASE 파일 (commit=…)
  const rel = fs.readFileSync(path.join(__dirname, 'RELEASE'), 'utf8');
  config.version = (rel.match(/^commit=(\w{7})/m) || [])[1] || null;
} catch { config.version = 'local'; }

const db = open(config.databasePath);
const applied = migrate(db); // 배포 스크립트도 먼저 실행하지만, 로컬 실행에서도 맞춰 둡니다
if (applied.length) console.log('DB 구조 변경 적용:', applied.join(', '));
if (config.isProd && !config.baseUrl.startsWith('https://')) console.warn('⚠️  BASE_URL 이 https 가 아닙니다.');

const app = createApp({ db, config });
const server = app.listen(config.port, config.host, () => console.log(`dutyteam: http://${config.host}:${config.port} (${config.baseUrl})`));
// 오래 쓰지 않은 계정 정리: 시작할 때와 6시간마다
function purge() {
  try { const r = purgeInactive(db, { days: config.inactiveDays }); if (r.users) console.log(`미사용 계정 정리(${config.inactiveDays}일): 계정 ${r.users}, 치프 승계 ${r.chiefs}, 소속 ${r.orgs}`); }
  catch (e) { console.error('미사용 계정 정리 실패:', e.message); }
}
purge(); setInterval(purge, 6 * 3600e3).unref();
function shutdown() { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
