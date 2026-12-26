// SQLite 연결과 표 구조 변경(번호 붙은 SQL 파일). WAL · 외래키 · 5초 대기 (서버 운영 표준매뉴얼 §5)
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const MIGRATIONS = path.join(__dirname, '..', 'migrations');

function open(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  return db;
}

/** 아직 적용하지 않은 migrations/NNN_*.sql 을 번호 순서로 한 파일씩 트랜잭션으로 적용합니다. 적용한 번호 목록을 돌려줍니다. */
function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)');
  const done = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version));
  const files = fs.readdirSync(MIGRATIONS).filter(f => /^\d{3}_.+\.sql$/.test(f)).sort();
  const applied = [];
  for (const f of files) {
    const v = parseInt(f, 10);
    if (done.has(v)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS, f), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(v, f, Date.now());
    })();
    applied.push(f);
  }
  return applied;
}

module.exports = { open, migrate, MIGRATIONS };

// 배포 때 따로 실행: node src/db.js migrate  (DATABASE_PATH 사용)
if (require.main === module && process.argv[2] === 'migrate') {
  const config = require('./config');
  const db = open(config.databasePath);
  const a = migrate(db);
  console.log(a.length ? `적용: ${a.join(', ')}` : '적용할 변경 없음');
  db.close();
}
