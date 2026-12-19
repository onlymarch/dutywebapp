// 오래 쓰지 않은 계정 정리: 마지막 접속(없으면 가입 시각)이 N일(기본 90일)보다 오래된 계정과 그 정보를 지웁니다.
//   - 계정을 지우면 세션·구성원 기록·신청이 외래키로 함께 지워지고, 명단 이름은 비워져 다시 쓸 수 있게 됩니다.
//   - 지울 사람이 어느 소속의 마지막 치프이고 남는 구성원이 있으면, 가장 최근에 접속한 구성원을 치프로 올립니다.
//   - 이번 정리로 승인된 구성원이 아무도 없게 된 소속은 소속째(신청·확정본·명단 포함) 지웁니다.
function purgeInactive(db, { days = 90, now = Date.now() } = {}) {
  if (!(days >= 30)) throw new Error('days must be >= 30');
  const cut = now - days * 864e5;
  const stale = db.prepare('SELECT id FROM users WHERE COALESCE(last_seen_at, created_at) < ?').all(cut).map(r => r.id);
  const out = { users: stale.length, chiefs: 0, orgs: 0 };
  if (!stale.length) return out;
  const S = JSON.stringify(stale);
  db.transaction(() => {
    const touched = db.prepare("SELECT DISTINCT org_id FROM memberships WHERE user_id IN (SELECT value FROM json_each(?))").all(S).map(r => r.org_id);
    for (const orgId of touched) {
      const keep = db.prepare("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND role = 'chief' AND status = 'active' AND user_id NOT IN (SELECT value FROM json_each(?))").get(orgId, S).n;
      if (keep) continue;
      const heir = db.prepare(`SELECT m.id, m.display_name FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.org_id = ? AND m.status = 'active' AND m.user_id NOT IN (SELECT value FROM json_each(?))
        ORDER BY COALESCE(u.last_seen_at, u.created_at) DESC LIMIT 1`).get(orgId, S);
      if (!heir) continue;
      db.prepare("UPDATE memberships SET role = 'chief' WHERE id = ?").run(heir.id);
      db.prepare('INSERT INTO audit_log (at, user_id, org_id, action, data) VALUES (?, NULL, ?, ?, ?)')
        .run(now, orgId, 'member.auto-chief', JSON.stringify({ member: heir.display_name, reason: `inactive ${days}d` }));
      out.chiefs++;
    }
    db.prepare('DELETE FROM users WHERE id IN (SELECT value FROM json_each(?))').run(S);
    for (const orgId of touched) {
      const left = db.prepare("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND status = 'active'").get(orgId).n;
      if (!left) { db.prepare('DELETE FROM orgs WHERE id = ?').run(orgId); out.orgs++; }
    }
    db.prepare('INSERT INTO audit_log (at, user_id, org_id, action, data) VALUES (?, NULL, NULL, ?, ?)').run(now, 'account.purge', JSON.stringify({ days, ...out }));
  })();
  return out;
}
module.exports = { purgeInactive };
