#!/usr/bin/env node
// SQLite 백업·검사 (marchvoca 의 db-tool 과 같은 방식). DATABASE_PATH 를 씁니다.
//   backup <out>   쓰는 중에도 온전한 사본(VACUUM INTO) + 무결성 검사
//   check <file>   무결성 검사 (실패하면 종료 코드 1)
//   stats [file]   표별 행 수 (JSON)
const fs = require('fs');
const Database = require('better-sqlite3');
const config = require('../src/config');
const [cmd, arg] = process.argv.slice(2);

function check(file) {
  const d = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const ok = d.pragma('integrity_check', { simple: true });
    const n = d.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table'").get().n;
    if (ok !== 'ok' || !n) throw new Error(`integrity_check: ${ok}, tables: ${n}`);
    return n;
  } finally { d.close(); }
}
function stats(file) {
  const d = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const names = d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    return Object.fromEntries(names.map(({ name }) => [name, d.prepare(`SELECT COUNT(*) n FROM "${name}"`).get().n]));
  } finally { d.close(); }
}
try {
  if (cmd === 'backup' && arg) {
    fs.rmSync(arg, { force: true });
    const d = new Database(config.databasePath, { fileMustExist: true });
    d.pragma('busy_timeout = 10000');
    d.prepare('VACUUM INTO ?').run(arg);
    d.close();
    console.error(`backup ok: ${check(arg)} tables`);
  } else if (cmd === 'check' && arg) console.error(`check ok: ${check(arg)} tables`);
  else if (cmd === 'stats') console.log(JSON.stringify(stats(arg || config.databasePath)));
  else { console.error('usage: db-tool.js backup <out> | check <file> | stats [file]'); process.exit(2); }
} catch (e) { console.error(`db-tool ${cmd} failed: ${e.message}`); process.exit(1); }
