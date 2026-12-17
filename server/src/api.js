// 팀 모드 API. 모든 권한 검사는 여기서 합니다(화면의 버튼 숨김은 편의일 뿐입니다).
//   구성원(member)  : 자기 신청만 읽고 고침(기간이 '입력 중'이고 마감일 전일 때), 확정·공개된 당직표 열람
//   치프(chief)     : 가입 승인·거절·내보내기, 역할 변경, 기간 열기·마감, 전원 신청 열람·확인, 명단 저장, 확정·공개
const express = require('express');
const { HttpError, cleanText, inviteCode, todayKST, daysInMonth } = require('./util');

module.exports = function makeApi({ db, config, auth, audit, limiter }) {
  const r = express.Router();
  const L = config.limits;
  const q = (sql) => db.prepare(sql);
  const now = () => Date.now();
  const h = fn => (req, res, next) => { try { const out = fn(req, res); if (out !== undefined) res.json(out); } catch (e) { next(e); } };
  const intParam = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new HttpError(404, '찾을 수 없습니다.'); return n; };

  // ---------- 공통 조회 ----------
  const membership = (orgId, userId) => q('SELECT * FROM memberships WHERE org_id = ? AND user_id = ?').get(orgId, userId);
  function orgFor(req, { chief = false } = {}) {
    const orgId = intParam(req.params.orgId);
    const org = q('SELECT * FROM orgs WHERE id = ?').get(orgId);
    const m = org && membership(orgId, req.user.id);
    if (!org || !m || m.status !== 'active') throw new HttpError(404, '소속을 찾을 수 없거나 아직 승인되지 않았습니다.', 'org');
    if (chief && m.role !== 'chief') throw new HttpError(403, '치프만 할 수 있습니다.', 'chief');
    return { org, m };
  }
  function periodFor(req, opts) {
    const { org, m } = orgFor(req, opts);
    const p = q('SELECT * FROM periods WHERE id = ? AND org_id = ?').get(intParam(req.params.periodId), org.id);
    if (!p) throw new HttpError(404, '기간을 찾을 수 없습니다.');
    return { org, m, p };
  }
  const activeChiefs = orgId => q("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND role = 'chief' AND status = 'active'").get(orgId).n;
  const periodOut = p => ({ id: p.id, year: p.year, month: p.month, status: p.status, deadline: p.deadline, note: p.note || '',
    editable: p.status === 'open' && (!p.deadline || todayKST() <= p.deadline) });
  const dayList = (v, N, max) => {
    if (v == null) return [];
    if (!Array.isArray(v)) throw new HttpError(400, '날짜 형식이 올바르지 않습니다.');
    const s = [...new Set(v.map(Number))].filter(d => Number.isInteger(d) && d >= 1 && d <= N).sort((a, b) => a - b);
    if (s.length !== new Set(v).size) throw new HttpError(400, '날짜는 1~{n}일만 고를 수 있습니다.', null, { n: N });
    if (s.length > max) throw new HttpError(400, '최대 {n}일까지 고를 수 있습니다.', null, { n: max });
    return s;
  };

  // ---------- 나 ----------
  r.get('/me', h(req => {
    const base = { devLogin: config.devLogin, providers: { kakao: !!config.kakaoRestKey, google: !!(config.googleClientId && config.googleClientSecret) }, contact: config.contact };
    if (!req.user) return { ...base, user: null };
    const u = req.user;
    const orgs = q(`SELECT o.id, o.name, m.role, m.status, m.display_name, m.person_name FROM memberships m JOIN orgs o ON o.id = m.org_id
                    WHERE m.user_id = ? AND m.status IN ('active', 'pending') ORDER BY o.name`).all(u.id)
      .map(o => ({ id: o.id, name: o.name, role: o.role, status: o.status, displayName: o.display_name, personName: o.person_name }));
    return { ...base, user: { id: u.id, name: u.name, provider: u.provider, consented: !!u.consented_at }, orgs };
  }));
  r.post('/me/consent', auth.requireLogin, h(req => {
    q('UPDATE users SET consented_at = ? WHERE id = ?').run(now(), req.user.id);
    audit(req, 'consent');
    return { ok: true };
  }));
  r.patch('/me', auth.requireLogin, h(req => {
    const name = cleanText(req.body && req.body.name, L.nameChars);
    if (!name) throw new HttpError(400, '이름을 입력하십시오.');
    q('UPDATE users SET name = ? WHERE id = ?').run(name, req.user.id);
    return { ok: true };
  }));
  // 탈퇴: 계정, 세션, 모든 소속의 신청과 구성원 기록을 지웁니다. 혼자 남은 소속은 소속째 지웁니다.
  r.delete('/me', auth.requireLogin, h((req, res) => {
    const u = req.user;
    const mine = q("SELECT * FROM memberships WHERE user_id = ? AND status = 'active' AND role = 'chief'").all(u.id);
    for (const m of mine) {
      const others = q("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND user_id != ? AND status = 'active'").get(m.org_id, u.id).n;
      if (others && activeChiefs(m.org_id) <= 1) {
        const o = q('SELECT name FROM orgs WHERE id = ?').get(m.org_id);
        throw new HttpError(400, "'{org}'의 유일한 치프입니다. 다른 구성원을 치프로 지정한 뒤 탈퇴하십시오.", 'last-chief', { org: o.name });
      }
    }
    db.transaction(() => {
      for (const m of mine) {
        const others = q("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND user_id != ? AND status = 'active'").get(m.org_id, u.id).n;
        if (!others) q('DELETE FROM orgs WHERE id = ?').run(m.org_id);
      }
      audit(req, 'account.delete', { data: { provider: u.provider } });
      q('DELETE FROM users WHERE id = ?').run(u.id); // memberships, requests, sessions 는 외래키로 함께 지워짐
    })();
    auth.clearSessionCookie(res);
    return { ok: true };
  }));

  // ---------- 소속 ----------
  r.post('/orgs', auth.requireConsent, h(req => {
    const name = cleanText(req.body && req.body.name, 60);
    const displayName = cleanText(req.body && req.body.displayName, L.nameChars) || req.user.name;
    if (!name) throw new HttpError(400, '소속 이름을 입력하십시오.');
    const n = q("SELECT COUNT(*) n FROM memberships WHERE user_id = ? AND role = 'chief' AND status = 'active'").get(req.user.id).n;
    if (n >= L.orgsPerUser) throw new HttpError(400, '치프로 있는 소속은 최대 {n}개입니다.', null, { n: L.orgsPerUser });
    let id;
    db.transaction(() => {
      id = q('INSERT INTO orgs (name, invite_code, created_at) VALUES (?, ?, ?)').run(name, inviteCode(), now()).lastInsertRowid;
      q("INSERT INTO memberships (org_id, user_id, role, status, display_name, person_name, created_at, decided_at) VALUES (?, ?, 'chief', 'active', ?, ?, ?, ?)")
        .run(id, req.user.id, displayName, displayName, now(), now());
      audit(req, 'org.create', { orgId: id, data: { name } });
    })();
    return { id: Number(id) };
  }));

  r.get('/orgs/:orgId', auth.requireConsent, h(req => {
    const { org, m } = orgFor(req);
    const out = { id: org.id, name: org.name, role: m.role, me: { displayName: m.display_name, personName: m.person_name } };
    out.periods = q('SELECT * FROM periods WHERE org_id = ? ORDER BY year DESC, month DESC LIMIT 24').all(org.id).map(periodOut);
    if (m.role === 'chief') {
      out.inviteCode = org.invite_code;
      out.members = q(`SELECT m.id, m.role, m.status, m.display_name, m.person_name, m.note, m.created_at, u.provider, u.id uid
                       FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? AND m.status IN ('active', 'pending')
                       ORDER BY m.status DESC, m.role, m.display_name`).all(org.id)
        .map(x => ({ id: x.id, role: x.role, status: x.status, displayName: x.display_name, personName: x.person_name, note: x.note || '', requestedAt: x.created_at, provider: x.provider, me: x.uid === req.user.id }));
    }
    return out;
  }));

  r.patch('/orgs/:orgId', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const name = cleanText(req.body && req.body.name, 60);
    if (!name) throw new HttpError(400, '소속 이름을 입력하십시오.');
    q('UPDATE orgs SET name = ? WHERE id = ?').run(name, org.id);
    audit(req, 'org.rename', { orgId: org.id, data: { name } });
    return { ok: true };
  }));

  r.delete('/orgs/:orgId', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    if (cleanText(req.body && req.body.confirm, 60) !== org.name) throw new HttpError(400, '확인을 위해 소속 이름을 정확히 입력하십시오.');
    q('DELETE FROM orgs WHERE id = ?').run(org.id);
    audit(req, 'org.delete', { data: { name: org.name } });
    return { ok: true };
  }));

  r.post('/orgs/:orgId/invite', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const code = inviteCode();
    q('UPDATE orgs SET invite_code = ? WHERE id = ?').run(code, org.id);
    audit(req, 'invite.rotate', { orgId: org.id });
    return { inviteCode: code };
  }));

  // 초대 코드로 소속 이름 미리 보기 (로그인 필요: 아무나 코드를 대입해 소속 이름을 캐지 못하게)
  r.get('/invite/:code', auth.requireLogin, h(req => {
    if (!limiter.take('invite:' + req.user.id, 30, 600e3)) throw new HttpError(429, '잠시 뒤 다시 시도하십시오.');
    const org = q('SELECT id, name FROM orgs WHERE invite_code = ?').get(String(req.params.code).toUpperCase());
    if (!org) throw new HttpError(404, '초대 코드가 맞지 않습니다. 치프에게 새 링크를 받으십시오.', 'invite');
    const m = membership(org.id, req.user.id);
    return { orgId: org.id, name: org.name, status: m ? m.status : null };
  }));

  r.post('/invite/:code/join', auth.requireConsent, h(req => {
    if (!limiter.take('invite:' + req.user.id, 30, 600e3)) throw new HttpError(429, '잠시 뒤 다시 시도하십시오.');
    const org = q('SELECT * FROM orgs WHERE invite_code = ?').get(String(req.params.code).toUpperCase());
    if (!org) throw new HttpError(404, '초대 코드가 맞지 않습니다. 치프에게 새 링크를 받으십시오.', 'invite');
    const displayName = cleanText(req.body && req.body.displayName, L.nameChars);
    const note = cleanText(req.body && req.body.note, L.noteChars);
    if (!displayName) throw new HttpError(400, '소속에서 쓰는 이름(명단의 이름)을 입력하십시오.');
    const cnt = q("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND status IN ('active','pending')").get(org.id).n;
    const m = membership(org.id, req.user.id);
    if (m && m.status === 'active') throw new HttpError(400, '이미 이 소속의 구성원입니다.');
    if (!m && cnt >= L.membersPerOrg) throw new HttpError(400, '이 소속은 인원이 가득 찼습니다.');
    if (m) q("UPDATE memberships SET status = 'pending', role = 'member', display_name = ?, note = ?, created_at = ?, decided_at = NULL WHERE id = ?").run(displayName, note, now(), m.id);
    else q('INSERT INTO memberships (org_id, user_id, display_name, note, created_at) VALUES (?, ?, ?, ?, ?)').run(org.id, req.user.id, displayName, note, now());
    audit(req, 'member.request', { orgId: org.id, data: { displayName } });
    return { ok: true, status: 'pending', orgId: org.id };
  }));

  // 치프: 가입 승인·거절·내보내기, 역할, 명단 이름 연결
  r.post('/orgs/:orgId/members/:memberId', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const t = q('SELECT * FROM memberships WHERE id = ? AND org_id = ?').get(intParam(req.params.memberId), org.id);
    if (!t || !['active', 'pending'].includes(t.status)) throw new HttpError(404, '구성원을 찾을 수 없습니다.');
    const b = req.body || {}, act = String(b.action || '');
    const isLastChief = t.role === 'chief' && t.status === 'active' && activeChiefs(org.id) <= 1;
    if (act === 'approve') {
      if (t.status !== 'pending') throw new HttpError(400, '승인 대기 중인 신청이 아닙니다.');
      const person = cleanText(b.personName, L.nameChars) || t.display_name;
      q("UPDATE memberships SET status = 'active', person_name = ?, decided_at = ? WHERE id = ?").run(person, now(), t.id);
    } else if (act === 'reject') {
      if (t.status !== 'pending') throw new HttpError(400, '승인 대기 중인 신청이 아닙니다.');
      q("UPDATE memberships SET status = 'rejected', decided_at = ? WHERE id = ?").run(now(), t.id);
    } else if (act === 'remove') {
      if (isLastChief) throw new HttpError(400, '마지막 치프는 내보낼 수 없습니다.');
      q('DELETE FROM requests WHERE user_id = ? AND period_id IN (SELECT id FROM periods WHERE org_id = ?)').run(t.user_id, org.id);
      q('DELETE FROM memberships WHERE id = ?').run(t.id);
    } else if (act === 'role') {
      const role = b.role === 'chief' ? 'chief' : 'member';
      if (t.status !== 'active') throw new HttpError(400, '승인된 구성원만 역할을 바꿀 수 있습니다.');
      if (role === 'member' && isLastChief) throw new HttpError(400, '마지막 치프는 구성원으로 바꿀 수 없습니다. 다른 치프를 먼저 지정하십시오.');
      q('UPDATE memberships SET role = ? WHERE id = ?').run(role, t.id);
    } else if (act === 'link') {
      if (t.status !== 'active') throw new HttpError(400, '승인된 구성원만 연결할 수 있습니다.');
      q('UPDATE memberships SET person_name = ? WHERE id = ?').run(cleanText(b.personName, L.nameChars) || null, t.id);
    } else throw new HttpError(400, '알 수 없는 작업입니다.');
    audit(req, 'member.' + act, { orgId: org.id, data: { member: t.display_name, role: b.role, personName: b.personName } });
    return { ok: true };
  }));

  r.post('/orgs/:orgId/leave', auth.requireConsent, h(req => {
    const orgId = intParam(req.params.orgId);
    const m = membership(orgId, req.user.id);
    if (!m || !['active', 'pending'].includes(m.status)) throw new HttpError(404, '소속을 찾을 수 없습니다.');
    const others = q("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND user_id != ? AND status = 'active'").get(orgId, req.user.id).n;
    if (m.role === 'chief' && m.status === 'active' && activeChiefs(orgId) <= 1 && others)
      throw new HttpError(400, '유일한 치프는 나갈 수 없습니다. 다른 구성원을 치프로 지정하십시오.', 'last-chief');
    db.transaction(() => {
      q('DELETE FROM requests WHERE user_id = ? AND period_id IN (SELECT id FROM periods WHERE org_id = ?)').run(req.user.id, orgId);
      q('DELETE FROM memberships WHERE id = ?').run(m.id);
      if (m.role === 'chief' && !others) q('DELETE FROM orgs WHERE id = ?').run(orgId);
      else audit(req, 'member.leave', { orgId, data: { member: m.display_name } });
    })();
    return { ok: true };
  }));

  // ---------- 명단·설정 (치프끼리 공유) ----------
  r.get('/orgs/:orgId/profile', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const row = q('SELECT p.*, u.name updater FROM org_profiles p LEFT JOIN users u ON u.id = p.updated_by WHERE org_id = ?').get(org.id);
    return row ? { data: JSON.parse(row.data), updatedAt: row.updated_at, updatedBy: row.updater || '' } : { data: null };
  }));
  r.put('/orgs/:orgId/profile', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const data = req.body && req.body.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.p)) throw new HttpError(400, '명단 형식이 올바르지 않습니다.');
    const s = JSON.stringify(data);
    if (s.length > L.profileBytes) throw new HttpError(400, '명단이 너무 큽니다.');
    q(`INSERT INTO org_profiles (org_id, data, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON CONFLICT(org_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by`).run(org.id, s, now(), req.user.id);
    audit(req, 'profile.save', { orgId: org.id, data: { people: data.p.length } });
    return { ok: true, updatedAt: now() };
  }));

  // ---------- 월별 기간 ----------
  r.post('/orgs/:orgId/periods', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const b = req.body || {}, y = Number(b.year), mo = Number(b.month);
    if (!(Number.isInteger(y) && y >= 2000 && y <= 2100 && Number.isInteger(mo) && mo >= 1 && mo <= 12)) throw new HttpError(400, '연월이 올바르지 않습니다.');
    const deadline = b.deadline ? String(b.deadline) : null;
    if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw new HttpError(400, '마감일 형식은 YYYY-MM-DD 입니다.');
    if (q('SELECT 1 FROM periods WHERE org_id = ? AND year = ? AND month = ?').get(org.id, y, mo)) throw new HttpError(400, '이미 열린 달입니다.');
    const id = q('INSERT INTO periods (org_id, year, month, deadline, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(org.id, y, mo, deadline, cleanText(b.note, L.noteChars), now()).lastInsertRowid;
    audit(req, 'period.open', { orgId: org.id, data: { y, m: mo, deadline } });
    return { id: Number(id) };
  }));
  r.patch('/orgs/:orgId/periods/:periodId', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req, { chief: true });
    const b = req.body || {};
    if (b.status !== undefined) {
      if (!['open', 'closed'].includes(b.status)) throw new HttpError(400, '상태 값이 올바르지 않습니다.');
      q('UPDATE periods SET status = ? WHERE id = ?').run(b.status, p.id);
    }
    if (b.deadline !== undefined) {
      if (b.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.deadline))) throw new HttpError(400, '마감일 형식은 YYYY-MM-DD 입니다.');
      q('UPDATE periods SET deadline = ? WHERE id = ?').run(b.deadline || null, p.id);
    }
    if (b.note !== undefined) q('UPDATE periods SET note = ? WHERE id = ?').run(cleanText(b.note, L.noteChars), p.id);
    audit(req, 'period.update', { orgId: org.id, data: { id: p.id, status: b.status, deadline: b.deadline } });
    return periodOut(q('SELECT * FROM periods WHERE id = ?').get(p.id));
  }));
  r.delete('/orgs/:orgId/periods/:periodId', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req, { chief: true });
    q('DELETE FROM periods WHERE id = ?').run(p.id);
    audit(req, 'period.delete', { orgId: org.id, data: { y: p.year, m: p.month } });
    return { ok: true };
  }));

  // ---------- 신청 ----------
  const reqOut = x => ({ off: JSON.parse(x.off), want: JSON.parse(x.want), note: x.note || '', updatedAt: x.updated_at, checkedAt: x.checked_at });
  r.get('/orgs/:orgId/periods/:periodId/requests', auth.requireConsent, h(req => {
    const { org, m, p } = periodFor(req);
    const mine = q('SELECT * FROM requests WHERE period_id = ? AND user_id = ?').get(p.id, req.user.id);
    const out = { period: periodOut(p), mine: mine ? reqOut(mine) : null };
    if (m.role === 'chief') {
      out.all = q(`SELECT m.id memberId, m.display_name, m.person_name, m.role, r.* FROM memberships m
                   LEFT JOIN requests r ON r.user_id = m.user_id AND r.period_id = ?
                   WHERE m.org_id = ? AND m.status = 'active' ORDER BY m.display_name`).all(p.id, org.id)
        .map(x => ({ memberId: x.memberId, displayName: x.display_name, personName: x.person_name, role: x.role, request: x.updated_at ? reqOut(x) : null }));
    }
    return out;
  }));
  r.put('/orgs/:orgId/periods/:periodId/requests/me', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req);
    if (p.status !== 'open') throw new HttpError(400, '신청이 마감되었습니다. 바꿀 내용이 있으면 치프에게 알리십시오.', 'closed');
    if (p.deadline && todayKST() > p.deadline) throw new HttpError(400, '마감일({d})이 지났습니다. 치프에게 알리십시오.', 'deadline', { d: p.deadline });
    const N = daysInMonth(p.year, p.month), b = req.body || {};
    const off = dayList(b.off, N, N), want = dayList(b.want, N, N);
    if (off.some(d => want.includes(d))) throw new HttpError(400, '같은 날을 휴무와 당직 희망으로 함께 고를 수 없습니다.');
    q(`INSERT INTO requests (period_id, user_id, off, want, note, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(period_id, user_id) DO UPDATE SET off = excluded.off, want = excluded.want, note = excluded.note, updated_at = excluded.updated_at, checked_at = NULL`)
      .run(p.id, req.user.id, JSON.stringify(off), JSON.stringify(want), cleanText(b.note, L.noteChars), now());
    audit(req, 'request.save', { orgId: org.id, data: { period: p.id, off: off.length, want: want.length } });
    return { ok: true };
  }));
  // 치프: 확인 표시
  r.post('/orgs/:orgId/periods/:periodId/requests/:memberId/check', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req, { chief: true });
    const t = q("SELECT * FROM memberships WHERE id = ? AND org_id = ? AND status = 'active'").get(intParam(req.params.memberId), org.id);
    if (!t) throw new HttpError(404, '구성원을 찾을 수 없습니다.');
    const n = q('UPDATE requests SET checked_at = ? WHERE period_id = ? AND user_id = ?').run(req.body && req.body.checked === false ? null : now(), p.id, t.user_id).changes;
    if (!n) throw new HttpError(400, '아직 제출하지 않은 구성원입니다.');
    return { ok: true };
  }));

  // ---------- 확정본 ----------
  r.get('/orgs/:orgId/periods/:periodId/schedule', auth.requireConsent, h(req => {
    const { m, p } = periodFor(req);
    const row = m.role === 'chief'
      ? q('SELECT s.*, u.name author FROM schedules s LEFT JOIN users u ON u.id = s.created_by WHERE period_id = ? ORDER BY version DESC LIMIT 1').get(p.id)
      : q('SELECT s.*, u.name author FROM schedules s LEFT JOIN users u ON u.id = s.created_by WHERE period_id = ? AND published = 1 ORDER BY version DESC LIMIT 1').get(p.id);
    return row ? { version: row.version, share: row.share, published: !!row.published, at: row.created_at, author: row.author || '' } : { version: 0 };
  }));
  r.post('/orgs/:orgId/periods/:periodId/schedule', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req, { chief: true });
    const share = String((req.body && req.body.share) || '');
    if (!/^[A-Za-z0-9_-]{10,}$/.test(share) || share.length > L.shareChars) throw new HttpError(400, '당직표 형식이 올바르지 않습니다.');
    // 공유 형식의 연월이 기간과 같은지 확인 (다른 달 결과를 잘못 올리는 실수 방지)
    let f;
    try { f = Buffer.from(share, 'base64url').toString('utf8').split('~'); } catch { f = []; }
    if (!['1', '2'].includes(f[0]) || Number(f[1]) !== p.year || Number(f[2]) !== p.month) throw new HttpError(400, '{y}년 {m}월 당직표가 아닙니다.', 'month', { y: p.year, m: p.month });
    const publish = !!(req.body && req.body.publish);
    const v = (q('SELECT MAX(version) v FROM schedules WHERE period_id = ?').get(p.id).v || 0) + 1;
    db.transaction(() => {
      q('INSERT INTO schedules (period_id, version, share, published, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)').run(p.id, v, share, publish ? 1 : 0, now(), req.user.id);
      if (publish) q("UPDATE periods SET status = 'published' WHERE id = ?").run(p.id);
      q('DELETE FROM schedules WHERE period_id = ? AND version <= ? AND published = 0').run(p.id, v - 10); // 오래된 초안 정리
    })();
    audit(req, publish ? 'schedule.publish' : 'schedule.draft', { orgId: org.id, data: { period: p.id, version: v } });
    return { version: v, published: publish };
  }));

  // 치프: 활동 기록 (최근 100건)
  r.get('/orgs/:orgId/audit', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    return q('SELECT a.at, a.action, a.data, u.name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.org_id = ? ORDER BY a.id DESC LIMIT 100').all(org.id)
      .map(x => ({ at: x.at, action: x.action, by: x.name || '', data: x.data ? JSON.parse(x.data) : null }));
  }));

  return r;
};
