// 팀 모드 API. 모든 권한 검사는 여기서 합니다(화면의 버튼 숨김은 편의일 뿐입니다).
//   구성원(member)  : 자기 신청만 읽고 고침(기간이 '입력 중'이고 마감일 전일 때), 확정·공개된 당직표 열람
//   치프(chief)     : 가입 승인·거절·내보내기, 역할 변경, 기간 열기·마감, 전원 신청 열람·확인, 명단 저장, 확정·공개
const express = require('express');
const { HttpError, cleanText, inviteCode: rawCode, normCode, todayKST, daysInMonth, normDate } = require('./util');

module.exports = function makeApi({ db, config, auth, audit, limiter }) {
  const r = express.Router();
  const L = config.limits;
  const q = (sql) => db.prepare(sql);
  // 짧은 초대 코드는 겹칠 수 있으므로 쓰이지 않은 코드가 나올 때까지 다시 뽑음
  const INVITE_TTL = 48 * 3600e3, FAIL_MAX = 10, FAIL_WIN = 3600e3;
  const inviteCode = () => {
    // 기한이 지난 코드는 비워서(자리표시 '~id') 다시 쓸 수 있게 함
    q("UPDATE orgs SET invite_code = '~' || id WHERE invite_expires_at < ? AND invite_code NOT LIKE '~%'").run(now());
    for (let i = 0; i < 2000; i++){ const c = rawCode(); if (!q('SELECT 1 FROM orgs WHERE invite_code = ?').get(c)) return c; }
    throw new HttpError(503, '초대 코드를 만들지 못했습니다. 잠시 뒤 다시 시도하십시오.');
  };
  /** 초대 코드로 소속 찾기: 틀린 코드는 계정·IP마다 1시간 10번까지, 기한(48시간)이 지난 코드는 거절 */
  function orgByCode(req, cols = '*') {
    const ku = 'invfail:u' + req.user.id, ki = 'invfail:ip' + req.ip;
    if (limiter.over(ku, FAIL_MAX) || limiter.over(ki, FAIL_MAX)) throw new HttpError(429, '초대 코드를 여러 번 틀렸습니다. 1시간 뒤 다시 시도하십시오.', 'invite-locked');
    const code = normCode(req.params.code);
    const org = code.length >= 4 && q(`SELECT ${cols}, invite_expires_at FROM orgs WHERE invite_code = ?`).get(code);
    if (!org || (org.invite_expires_at && org.invite_expires_at < now())) {
      limiter.take(ku, 1e9, FAIL_WIN); limiter.take(ki, 1e9, FAIL_WIN);
      if (org) throw new HttpError(410, '초대 코드의 유효기간(48시간)이 지났습니다. 치프에게 새 코드를 받으십시오.', 'invite-expired');
      throw new HttpError(404, '초대 코드가 맞지 않습니다. 치프에게 코드를 다시 확인하십시오.', 'invite');
    }
    return org;
  }
  const now = () => Date.now();
  // 사람 이름: 한글이 들어 있으면 띄어쓰기를 모두 지움('홍 길동' → '홍길동'), 아니면 여러 칸을 한 칸으로(영문 이름 보존)
  const personName = (v, max = L.nameChars) => { const x = cleanText(v, max); return /[가-힣]/.test(x) ? x.replace(/\s+/g, '') : x; };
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
  // 레벨별 신청 시작일: orgs.level_lead = 레벨1..4마다 [개월, 일] = '대상 달 n개월 전 그 달 d일부터', null = 제한 없음.
  //   예: [1, 3] → 4월 당직은 3월 3일부터, [3, 5] → 1월 5일부터. 그 달에 없는 날(2월 30일 등)은 그 달 마지막 날.
  //   예전 형식(정수 = 대상 달 1일 며칠 전)은 다시 저장할 때까지 그대로 적용합니다.
  // 레벨을 정하지 않은 사람은 레벨 3으로 봅니다(앱 기본값과 같음).
  const okLead = v => v === null || (Array.isArray(v) && v.length === 2 && Number.isInteger(v[0]) && v[0] >= 1 && v[0] <= 12 && Number.isInteger(v[1]) && v[1] >= 1 && v[1] <= 31);
  const okOldLead = v => Number.isInteger(v) && v >= 0 && v <= 180;
  const leadOf = org => { try { const a = JSON.parse(org.level_lead || 'null'); return Array.isArray(a) && a.length === 4 ? a.map(v => okLead(v) || okOldLead(v) ? v : null) : [null, null, null, null]; } catch (e) { return [null, null, null, null]; } };
  const levelOfMember = memberId => { const P = personOf(memberId); return P && P.level >= 1 && P.level <= 4 ? P.level : 3; };
  const opensAt = (org, p, level) => {
    const v = leadOf(org)[level - 1]; if (v == null) return null;
    if (!Array.isArray(v)) return new Date(Date.UTC(p.year, p.month - 1, 1) - v * 86400e3).toISOString().slice(0, 10);
    const first = new Date(Date.UTC(p.year, p.month - 1 - v[0], 1)), y = first.getUTCFullYear(), m = first.getUTCMonth();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(v[1], last))).toISOString().slice(0, 10);
  };
  /** 이 구성원에게 보이는 기간: 시작일 전이면 editable=false, notYet=true */
  const memberPeriodOut = (p, org, memberId) => {
    const o = periodOut(p), at = opensAt(org, p, levelOfMember(memberId));
    if (at) { o.opensAt = at; if (o.editable && todayKST() < at) { o.editable = false; o.notYet = true; } }
    return o;
  };
  // 치프가 등록한 구성원 명단(가입 가능한 이름)과 사람별 신청 한도
  const personOf = memberId => q('SELECT * FROM org_people WHERE member_id = ?').get(memberId);
  const nextSort = orgId => (q('SELECT MAX(sort) m FROM org_people WHERE org_id = ?').get(orgId).m || 0) + 1;
  const peopleCount = orgId => q('SELECT COUNT(*) n FROM org_people WHERE org_id = ?').get(orgId).n;
  const releasePerson = memberId => q('UPDATE org_people SET member_id = NULL WHERE member_id = ?').run(memberId);
  const dowLimitVal = v => {
    if (v === null || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 7) throw new HttpError(400, '요일 한도는 0~7 사이 숫자로 입력하십시오. 비우면 제한이 없습니다.');
    return n;
  };
  /** 요일 목록(0=일 … 6=토). 중복은 지우고 정렬 */
  const dowList = v => {
    if (v == null) return [];
    if (!Array.isArray(v) || !v.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) throw new HttpError(400, '요일 형식이 올바르지 않습니다.');
    return [...new Set(v)].sort((a, b) => a - b);
  };
  const limitVal = v => {
    if (v === null || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 31) throw new HttpError(400, '한도는 0~31 사이 숫자로 입력하십시오. 비우면 제한이 없습니다.');
    return n;
  };
  // 이름 뒤 대괄호 = [레벨, 가중치, 월 최대]. 앞에서부터 필요한 만큼, 빈칸은 건너뜀
  //   '홍길동[2]' → 레벨 2 · '홍길동[2,1.5,8]' → 레벨 2, 가중치 1.5, 월 최대 8 · '홍길동[,,6]' → 월 최대만 6
  //   대괄호 안이 숫자 형식이 아니면 이름의 일부로 봅니다. 값이 범위를 벗어나면 오류
  const parseName = v => {
    const raw = cleanText(v, L.nameChars + 20);
    const m = /^(.*?)\s*[\[［]\s*([\d.]*)\s*(?:[,，]\s*([\d.]*)\s*)?(?:[,，]\s*([\d.]*)\s*)?[\]］]$/.exec(raw);
    if (!m || !(m[2] || m[3] || m[4]) || !personName(m[1])) return { name: personName(raw) };
    const out = { name: personName(m[1]) };
    if (m[2]) out.level = levelVal(m[2]);
    if (m[3]) out.weight = weightVal(m[3]);
    if (m[4]) out.maxDuty = maxVal(m[4]);
    return out;
  };
  const levelVal = v => {
    if (v === null || v === '') return null;
    const n = Number(v);
    if (![1, 2, 3, 4].includes(n)) throw new HttpError(400, '레벨은 1~4 중 하나입니다.');
    return n;
  };
  const weightVal = v => {
    if (v === null || v === '') return null;
    const n = Number(v);
    if (!(n >= 0.1 && n <= 10)) throw new HttpError(400, '가중치는 0.1~10 사이 숫자입니다.');
    return Math.round(n * 100) / 100;
  };
  const maxVal = v => {
    if (v === null || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 31) throw new HttpError(400, '월 최대는 0~31 사이 정수입니다. 비우면 제한이 없습니다.');
    return n;
  };
  // 명단 행의 레벨·가중치·월 최대를 주어진 것만 고침
  const setAttrs = (id, a) => {
    if (a.level !== undefined) q('UPDATE org_people SET level = ? WHERE id = ?').run(levelVal(a.level), id);
    if (a.weight !== undefined) q('UPDATE org_people SET weight = ? WHERE id = ?').run(weightVal(a.weight), id);
    if (a.maxDuty !== undefined) q('UPDATE org_people SET max_duty = ? WHERE id = ?').run(maxVal(a.maxDuty), id);
  };
  const hasAttrs = a => a.level !== undefined || a.weight !== undefined || a.maxDuty !== undefined;
  const personOut = x => ({ id: x.id, name: x.name, level: x.level, weight: x.weight, maxDuty: x.max_duty, offMax: x.off_max, wantMax: x.want_max, offDowMax: x.off_dow_max, wantDowMax: x.want_dow_max, memberId: x.member_id,
    status: x.mstatus || null, role: x.mrole || null, provider: x.provider || null, me: !!x.isme });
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
    const displayName = personName(req.body && req.body.displayName) || personName(req.user.name);
    if (!name) throw new HttpError(400, '소속 이름을 입력하십시오.');
    const n = q("SELECT COUNT(*) n FROM memberships WHERE user_id = ? AND role = 'chief' AND status = 'active'").get(req.user.id).n;
    if (n >= L.orgsPerUser) throw new HttpError(400, '치프로 있는 소속은 최대 {n}개입니다.', null, { n: L.orgsPerUser });
    let id;
    db.transaction(() => {
      id = q('INSERT INTO orgs (name, invite_code, created_at) VALUES (?, ?, ?)').run(name, inviteCode(), now()).lastInsertRowid;
      q('UPDATE orgs SET invite_expires_at = ? WHERE id = ?').run(now() + INVITE_TTL, id);
      q("INSERT INTO memberships (org_id, user_id, role, status, display_name, person_name, created_at, decided_at) VALUES (?, ?, 'chief', 'active', ?, ?, ?, ?)")
        .run(id, req.user.id, displayName, displayName, now(), now());
      const mid = q('SELECT id FROM memberships WHERE org_id = ? AND user_id = ?').get(id, req.user.id).id;
      q('INSERT INTO org_people (org_id, name, member_id, sort, created_at) VALUES (?, ?, ?, 1, ?)').run(id, displayName, mid, now());
      audit(req, 'org.create', { orgId: id, data: { name } });
    })();
    return { id: Number(id) };
  }));

  r.get('/orgs/:orgId', auth.requireConsent, h(req => {
    const { org, m } = orgFor(req);
    const out = { id: org.id, name: org.name, role: m.role, me: { displayName: m.display_name, personName: m.person_name } };
    out.periods = q('SELECT * FROM periods WHERE org_id = ? ORDER BY year DESC, month DESC LIMIT 24').all(org.id).map(p => memberPeriodOut(p, org, m.id));
    // 내 신청 요약(본인 것만): 신청 중인 달마다 큰 버튼에 제출 여부와 고른 날을 보여 주는 데 씀
    const mineQ = q('SELECT updated_at, off, want, off_dow, want_dow FROM requests WHERE period_id = ? AND user_id = ?');
    for (const p of out.periods) {
      const x = mineQ.get(p.id, req.user.id);
      p.mine = x ? { at: x.updated_at, off: JSON.parse(x.off), want: JSON.parse(x.want), offDow: JSON.parse(x.off_dow), wantDow: JSON.parse(x.want_dow) } : null;
    }
    if (m.role === 'chief') {
      out.inviteCode = org.invite_code.startsWith('~') ? null : org.invite_code; out.inviteExpiresAt = org.invite_expires_at; out.searchable = !!org.searchable; out.levelLead = leadOf(org);
      out.members = q(`SELECT m.id, m.role, m.status, m.display_name, m.person_name, m.note, m.created_at, u.provider, u.id uid
                       FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? AND m.status IN ('active', 'pending')
                       ORDER BY m.status DESC, m.role, m.display_name`).all(org.id)
        .map(x => ({ id: x.id, role: x.role, status: x.status, displayName: x.display_name, personName: x.person_name, note: x.note || '', requestedAt: x.created_at, provider: x.provider, me: x.uid === req.user.id }));
      out.people = q(`SELECT p.*, m.status mstatus, m.role mrole, u.provider, (m.user_id = ?) isme FROM org_people p
                      LEFT JOIN memberships m ON m.id = p.member_id LEFT JOIN users u ON u.id = m.user_id
                      WHERE p.org_id = ? ORDER BY p.sort, p.id`).all(req.user.id, org.id).map(personOut);
      for (const x of out.members) { const pp = out.people.find(y => y.memberId === x.id); x.personId = pp ? pp.id : null; }
    }
    return out;
  }));

  r.patch('/orgs/:orgId', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const b = req.body || {};
    if (b.levelLead !== undefined) {
      const a = b.levelLead;
      if (!Array.isArray(a) || a.length !== 4 || !a.every(okLead))
        throw new HttpError(400, '신청 시작일은 1~12개월 전, 1~31일이거나 빈칸이어야 합니다.', 'lead');
      q('UPDATE orgs SET level_lead = ? WHERE id = ?').run(a.every(v => v === null) ? null : JSON.stringify(a), org.id);
      audit(req, 'org.levelLead', { orgId: org.id, data: { lead: a } });
      if (b.name === undefined && b.searchable === undefined) return { ok: true };
    }
    if (b.searchable !== undefined) {
      q('UPDATE orgs SET searchable = ? WHERE id = ?').run(b.searchable ? 1 : 0, org.id);
      audit(req, 'org.searchable', { orgId: org.id, data: { on: !!b.searchable } });
      if (b.name === undefined) return { ok: true };
    }
    const name = cleanText(b.name, 60);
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
    const code = inviteCode(), exp = now() + INVITE_TTL;
    q('UPDATE orgs SET invite_code = ?, invite_expires_at = ? WHERE id = ?').run(code, exp, org.id);
    audit(req, 'invite.rotate', { orgId: org.id });
    return { inviteCode: code, inviteExpiresAt: exp };
  }));

  // 초대 코드로 소속 이름 미리 보기 (로그인 필요: 아무나 코드를 대입해 소속 이름을 캐지 못하게)
  r.get('/invite/:code', auth.requireLogin, h(req => {
    if (!limiter.take('invite:' + req.user.id, 30, 600e3)) throw new HttpError(429, '잠시 뒤 다시 시도하십시오.');
    const org = orgByCode(req, 'id, name');
    const m = membership(org.id, req.user.id);
    return { orgId: org.id, name: org.name, status: m ? m.status : null };
  }));

  // 가입 신청 (두 경로)
  //   초대 코드: 아무 이름으로나 신청 가능. 명단에 같은 이름이 비어 있으면 그 이름에 연결, 없으면 치프가 승인할 때 명단에 추가
  //   소속 찾기: 치프가 명단에 미리 등록한(아직 아무도 쓰지 않은) 이름이어야 신청 가능
  //   초대 코드(48시간 유효) + 명단에 미리 등록된 이름이면 바로 구성원(치프가 코드를 준 사람이고 이름도 맞으므로).
  //   그 밖(명단에 없는 이름, 소속 찾기)은 치프가 승인해야 구성원이 됩니다(이름만 알면 남을 사칭할 수 있으므로).
  function joinOrg(req, org, { listedOnly }) {
    const displayName = personName(req.body && req.body.displayName);
    const note = cleanText(req.body && req.body.note, L.noteChars);
    if (!displayName) throw new HttpError(400, '소속에서 쓰는 이름(명단의 이름)을 입력하십시오.');
    const cnt = q("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND status IN ('active','pending')").get(org.id).n;
    const m = membership(org.id, req.user.id);
    if (m && m.status === 'active') throw new HttpError(400, '이미 이 소속의 구성원입니다.');
    if (!m && cnt >= L.membersPerOrg) throw new HttpError(400, '이 소속은 인원이 가득 찼습니다.');
    const P = q('SELECT * FROM org_people WHERE org_id = ? AND name = ?').get(org.id, displayName);
    if (listedOnly) {
      if (!peopleCount(org.id)) throw new HttpError(400, '치프가 아직 구성원 명단을 등록하지 않았습니다. 초대 링크로 가입하거나 치프에게 알리십시오.', 'no-people');
      if (!P) throw new HttpError(400, "'{name}'은(는) 이 소속의 구성원 명단에 없습니다. 치프가 등록한 이름과 똑같이 입력하거나 초대 링크로 가입하십시오.", 'not-listed', { name: displayName });
    }
    if (P && P.member_id && !(m && P.member_id === m.id)) throw new HttpError(409, "'{name}'(으)로는 이미 다른 계정이 가입했습니다. 본인이 맞으면 치프에게 알리십시오.", 'taken', { name: P.name });
    const name = P ? P.name : displayName, auto = !listedOnly && !!P, st = auto ? 'active' : 'pending', dec = auto ? now() : null;
    db.transaction(() => {
      let mid;
      if (m) { q("UPDATE memberships SET status = ?, role = 'member', display_name = ?, person_name = ?, note = ?, created_at = ?, decided_at = ? WHERE id = ?").run(st, name, name, note, now(), dec, m.id); mid = m.id; }
      else mid = q('INSERT INTO memberships (org_id, user_id, status, display_name, person_name, note, created_at, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(org.id, req.user.id, st, name, name, note, now(), dec).lastInsertRowid;
      releasePerson(mid);
      if (P) q('UPDATE org_people SET member_id = ? WHERE id = ?').run(mid, P.id);
    })();
    audit(req, auto ? 'member.join' : 'member.request', { orgId: org.id, data: { displayName: name, via: listedOnly ? 'search' : 'invite', listed: !!P, auto } });
    return { ok: true, status: st, orgId: org.id, listed: !!P };
  }
  r.post('/invite/:code/join', auth.requireConsent, h(req => {
    if (!limiter.take('invite:' + req.user.id, 30, 600e3)) throw new HttpError(429, '잠시 뒤 다시 시도하십시오.');
    const org = orgByCode(req);
    return joinOrg(req, org, { listedOnly: false });
  }));
  // 소속 찾기: 이름 일부(2자 이상)로 검색. 치프가 [소속 찾기에 표시]를 끈 소속은 나오지 않음
  r.get('/org-search', auth.requireConsent, h(req => {
    if (!limiter.take('search:' + req.user.id, 60, 600e3)) throw new HttpError(429, '잠시 뒤 다시 시도하십시오.');
    const qs = cleanText(req.query.q, 60);
    if (qs.length < 2) throw new HttpError(400, '소속 이름을 2자 이상 입력하십시오.');
    const like = '%' + qs.replace(/[\\%_]/g, c => '\\' + c) + '%';
    return q(`SELECT o.id, o.name, m.status FROM orgs o LEFT JOIN memberships m ON m.org_id = o.id AND m.user_id = ?
              WHERE o.searchable = 1 AND o.name LIKE ? ESCAPE '\\' ORDER BY (o.name = ?) DESC, length(o.name), o.name LIMIT 10`).all(req.user.id, like, qs)
      .map(x => ({ id: x.id, name: x.name, status: x.status && x.status !== 'rejected' ? x.status : null }));
  }));
  r.post('/orgs/:orgId/join', auth.requireConsent, h(req => {
    if (!limiter.take('invite:' + req.user.id, 30, 600e3)) throw new HttpError(429, '잠시 뒤 다시 시도하십시오.');
    const org = q('SELECT * FROM orgs WHERE id = ? AND searchable = 1').get(intParam(req.params.orgId));
    if (!org) throw new HttpError(404, '소속을 찾을 수 없습니다.');
    return joinOrg(req, org, { listedOnly: true });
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
      let P = personOf(t.id);
      if (!P) { // 초대 코드로 명단에 없는 이름으로 신청한 경우: 명단에 추가(같은 이름이 비어 있으면 연결)
        const same = q('SELECT * FROM org_people WHERE org_id = ? AND name = ?').get(org.id, t.display_name);
        if (same && same.member_id) throw new HttpError(409, "'{name}'(으)로는 이미 다른 계정이 가입했습니다. 본인이 맞으면 치프에게 알리십시오.", 'taken', { name: same.name });
        if (!same && peopleCount(org.id) >= L.membersPerOrg) throw new HttpError(400, '명단은 최대 {n}명입니다.', null, { n: L.membersPerOrg });
        const pid = same ? same.id : q('INSERT INTO org_people (org_id, name, sort, created_at) VALUES (?, ?, ?, ?)').run(org.id, t.display_name, nextSort(org.id), now()).lastInsertRowid;
        q('UPDATE org_people SET member_id = ? WHERE id = ?').run(t.id, pid);
        P = personOf(t.id);
      }
      q("UPDATE memberships SET status = 'active', person_name = ?, decided_at = ? WHERE id = ?").run(P.name, now(), t.id);
    } else if (act === 'reject') {
      if (t.status !== 'pending') throw new HttpError(400, '승인 대기 중인 신청이 아닙니다.');
      db.transaction(() => { q("UPDATE memberships SET status = 'rejected', decided_at = ? WHERE id = ?").run(now(), t.id); releasePerson(t.id); })();
    } else if (act === 'remove') {
      if (isLastChief) throw new HttpError(400, '마지막 치프는 내보낼 수 없습니다.');
      q('DELETE FROM requests WHERE user_id = ? AND period_id IN (SELECT id FROM periods WHERE org_id = ?)').run(t.user_id, org.id);
      q('DELETE FROM schedule_comments WHERE user_id = ? AND period_id IN (SELECT id FROM periods WHERE org_id = ?)').run(t.user_id, org.id);
      q('DELETE FROM schedule_acks WHERE user_id = ? AND period_id IN (SELECT id FROM periods WHERE org_id = ?)').run(t.user_id, org.id);
      q('DELETE FROM memberships WHERE id = ?').run(t.id);
    } else if (act === 'role') {
      const role = b.role === 'chief' ? 'chief' : 'member';
      if (t.status !== 'active') throw new HttpError(400, '승인된 구성원만 역할을 바꿀 수 있습니다.');
      if (role === 'member' && isLastChief) throw new HttpError(400, '마지막 치프는 구성원으로 바꿀 수 없습니다. 다른 치프를 먼저 지정하십시오.');
      q('UPDATE memberships SET role = ? WHERE id = ?').run(role, t.id);
    } else if (act === 'link') {
      // 다른 이름(명단에서 아직 아무도 쓰지 않은 이름)으로 바꿔 연결
      const P = q('SELECT * FROM org_people WHERE id = ? AND org_id = ?').get(Number(b.personId), org.id);
      if (!P) throw new HttpError(404, '명단에서 이름을 찾을 수 없습니다.');
      if (P.member_id && P.member_id !== t.id) throw new HttpError(409, "'{name}'(으)로는 이미 다른 계정이 가입했습니다. 본인이 맞으면 치프에게 알리십시오.", 'taken', { name: P.name });
      db.transaction(() => { releasePerson(t.id); q('UPDATE org_people SET member_id = ? WHERE id = ?').run(t.id, P.id); q('UPDATE memberships SET person_name = ? WHERE id = ?').run(P.name, t.id); })();
      b.personName = P.name;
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
      q('DELETE FROM schedule_comments WHERE user_id = ? AND period_id IN (SELECT id FROM periods WHERE org_id = ?)').run(req.user.id, orgId);
      q('DELETE FROM schedule_acks WHERE user_id = ? AND period_id IN (SELECT id FROM periods WHERE org_id = ?)').run(req.user.id, orgId);
      q('DELETE FROM memberships WHERE id = ?').run(m.id);
      if (m.role === 'chief' && !others) q('DELETE FROM orgs WHERE id = ?').run(orgId);
      else audit(req, 'member.leave', { orgId, data: { member: m.display_name } });
    })();
    return { ok: true };
  }));

  // ---------- 구성원 명단(가입 가능한 이름)·신청 한도 (치프) ----------
  r.post('/orgs/:orgId/people', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const raw = req.body && req.body.names;
    if (!Array.isArray(raw)) throw new HttpError(400, '이름을 입력하십시오.');
    const items = raw.map(parseName).filter(x => x.name);
    if (!items.length) throw new HttpError(400, '이름을 입력하십시오.');
    let added = 0, leveled = 0;
    db.transaction(() => {
      for (const it of items) {
        const have = q('SELECT id FROM org_people WHERE org_id = ? AND name = ?').get(org.id, it.name);
        if (have) { // 이미 있는 이름: '[…]'을 붙였으면 그 값만 고침
          if (hasAttrs(it)) { setAttrs(have.id, it); leveled++; }
          continue;
        }
        if (peopleCount(org.id) >= L.membersPerOrg) throw new HttpError(400, '명단은 최대 {n}명입니다.', null, { n: L.membersPerOrg });
        const id = q('INSERT INTO org_people (org_id, name, sort, created_at) VALUES (?, ?, ?, ?)').run(org.id, it.name, nextSort(org.id), now()).lastInsertRowid;
        setAttrs(id, it); added++;
      }
    })();
    audit(req, 'people.add', { orgId: org.id, data: { added, leveled } });
    return { ok: true, added, skipped: items.length - added, leveled };
  }));
  // 치프: 명단 순서 바꾸기. ids 는 이 소속 명단의 모든 id 를 원하는 순서로
  r.post('/orgs/:orgId/people/order', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const ids = (req.body && req.body.ids) || [];
    const have = q('SELECT id FROM org_people WHERE org_id = ?').all(org.id).map(x => x.id);
    if (!Array.isArray(ids) || ids.length !== have.length || new Set(ids).size !== ids.length || !ids.every(i => have.includes(i)))
      throw new HttpError(400, '명단이 바뀌었습니다. 새로 고친 뒤 다시 하십시오.', 'stale');
    db.transaction(() => ids.forEach((id, i) => q('UPDATE org_people SET sort = ? WHERE id = ?').run(i + 1, id)))();
    audit(req, 'people.order', { orgId: org.id, data: { n: ids.length } });
    return { ok: true };
  }));
  r.post('/orgs/:orgId/people/limits', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const b = req.body || {};
    const sets = [], vals = [];
    if (b.offMax !== undefined) { sets.push('off_max = ?'); vals.push(limitVal(b.offMax)); }
    if (b.wantMax !== undefined) { sets.push('want_max = ?'); vals.push(limitVal(b.wantMax)); }
    if (b.offDowMax !== undefined) { sets.push('off_dow_max = ?'); vals.push(dowLimitVal(b.offDowMax)); }
    if (b.wantDowMax !== undefined) { sets.push('want_dow_max = ?'); vals.push(dowLimitVal(b.wantDowMax)); }
    if (!sets.length) throw new HttpError(400, '바꿀 내용이 없습니다.');
    const n = q(`UPDATE org_people SET ${sets.join(', ')} WHERE org_id = ?`).run(...vals, org.id).changes;
    audit(req, 'people.limits', { orgId: org.id, data: { offMax: b.offMax, wantMax: b.wantMax, offDowMax: b.offDowMax, wantDowMax: b.wantDowMax } });
    return { ok: true, changed: n };
  }));
  r.patch('/orgs/:orgId/people/:personId', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const P = q('SELECT * FROM org_people WHERE id = ? AND org_id = ?').get(intParam(req.params.personId), org.id);
    if (!P) throw new HttpError(404, '명단에서 이름을 찾을 수 없습니다.');
    const b = req.body || {};
    db.transaction(() => {
      if (b.name !== undefined) {
        const pn = parseName(b.name), nm = pn.name;
        for (const k of ['level', 'weight', 'maxDuty']) if (pn[k] !== undefined && b[k] === undefined) b[k] = pn[k];
        if (!nm) throw new HttpError(400, '이름을 입력하십시오.');
        const dup = q('SELECT id FROM org_people WHERE org_id = ? AND name = ? AND id != ?').get(org.id, nm, P.id);
        if (dup) throw new HttpError(400, "'{name}'은(는) 이미 명단에 있습니다.", null, { name: nm });
        q('UPDATE org_people SET name = ? WHERE id = ?').run(nm, P.id);
        if (P.member_id) q('UPDATE memberships SET person_name = ? WHERE id = ?').run(nm, P.member_id);
      }
      setAttrs(P.id, b);
      if (b.offMax !== undefined) q('UPDATE org_people SET off_max = ? WHERE id = ?').run(limitVal(b.offMax), P.id);
      if (b.wantMax !== undefined) q('UPDATE org_people SET want_max = ? WHERE id = ?').run(limitVal(b.wantMax), P.id);
      if (b.offDowMax !== undefined) q('UPDATE org_people SET off_dow_max = ? WHERE id = ?').run(dowLimitVal(b.offDowMax), P.id);
      if (b.wantDowMax !== undefined) q('UPDATE org_people SET want_dow_max = ? WHERE id = ?').run(dowLimitVal(b.wantDowMax), P.id);
    })();
    audit(req, 'people.update', { orgId: org.id, data: { name: P.name, to: b.name, level: b.level, weight: b.weight, maxDuty: b.maxDuty, offMax: b.offMax, wantMax: b.wantMax, offDowMax: b.offDowMax, wantDowMax: b.wantDowMax } });
    return { ok: true };
  }));
  r.delete('/orgs/:orgId/people/:personId', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    const P = q('SELECT * FROM org_people WHERE id = ? AND org_id = ?').get(intParam(req.params.personId), org.id);
    if (!P) throw new HttpError(404, '명단에서 이름을 찾을 수 없습니다.');
    if (P.member_id) throw new HttpError(400, '가입한 구성원의 이름은 지울 수 없습니다. 먼저 구성원을 내보내십시오.');
    q('DELETE FROM org_people WHERE id = ?').run(P.id);
    audit(req, 'people.delete', { orgId: org.id, data: { name: P.name } });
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
    const deadline = b.deadline ? normDate(b.deadline) : null;
    if (b.deadline && !deadline) throw new HttpError(400, '마감일은 2027-01-25 또는 2027-1-25처럼 입력하십시오.');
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
      const dl = b.deadline ? normDate(b.deadline) : null;
      if (b.deadline && !dl) throw new HttpError(400, '마감일은 2027-01-25 또는 2027-1-25처럼 입력하십시오.');
      q('UPDATE periods SET deadline = ? WHERE id = ?').run(dl, p.id);
    }
    if (b.note !== undefined) q('UPDATE periods SET note = ? WHERE id = ?').run(cleanText(b.note, L.noteChars), p.id);
    audit(req, 'period.update', { orgId: org.id, data: { id: p.id, status: b.status, deadline: b.deadline === undefined ? undefined : normDate(b.deadline) } });
    return periodOut(q('SELECT * FROM periods WHERE id = ?').get(p.id));
  }));
  r.delete('/orgs/:orgId/periods/:periodId', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req, { chief: true });
    q('DELETE FROM periods WHERE id = ?').run(p.id);
    audit(req, 'period.delete', { orgId: org.id, data: { y: p.year, m: p.month } });
    return { ok: true };
  }));

  // ---------- 신청 ----------
  const reqOut = x => ({ off: JSON.parse(x.off), want: JSON.parse(x.want), offDow: JSON.parse(x.off_dow || '[]'), wantDow: JSON.parse(x.want_dow || '[]'), note: x.note || '', updatedAt: x.updated_at, checkedAt: x.checked_at });
  r.get('/orgs/:orgId/periods/:periodId/requests', auth.requireConsent, h(req => {
    const { org, m, p } = periodFor(req);
    const mine = q('SELECT * FROM requests WHERE period_id = ? AND user_id = ?').get(p.id, req.user.id);
    const P = personOf(m.id);
    const out = { period: memberPeriodOut(p, org, m.id), mine: mine ? reqOut(mine) : null, limits: { off: P ? P.off_max : null, want: P ? P.want_max : null, offDow: P ? P.off_dow_max : null, wantDow: P ? P.want_dow_max : null } };
    // 제출 현황: 모든 구성원이 누가 냈는지는 볼 수 있음(날짜·메모는 치프만)
    out.board = q(`SELECT COALESCE(m.person_name, m.display_name) name, (r.updated_at IS NOT NULL) done, (m.user_id = ?) me FROM memberships m
                   LEFT JOIN requests r ON r.user_id = m.user_id AND r.period_id = ?
                   LEFT JOIN org_people op ON op.member_id = m.id
                   WHERE m.org_id = ? AND m.status = 'active' ORDER BY op.sort IS NULL, op.sort, name`).all(req.user.id, p.id, org.id)
      .map(x => ({ name: x.name, done: !!x.done, me: !!x.me }));
    // 날짜별 신청 인원: 다른 구성원(나 제외)이 그날을 휴무 희망·당직 희망으로 고른 사람 수. 이름은 주지 않음.
    // 요일 신청(매주 그 요일)도 그 요일의 날짜마다 셉니다. 한 사람은 하루에 한 번만 셉니다.
    {
      const N = daysInMonth(p.year, p.month), first = new Date(Date.UTC(p.year, p.month - 1, 1)).getUTCDay();
      const off = new Array(N + 1).fill(0), want = new Array(N + 1).fill(0);
      const js = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
      q(`SELECT r.off, r.want, r.off_dow, r.want_dow FROM requests r JOIN memberships m ON m.user_id = r.user_id AND m.org_id = ? AND m.status = 'active'
         WHERE r.period_id = ? AND r.user_id != ?`).all(org.id, p.id, req.user.id).forEach(x => {
        const o = new Set(js(x.off)), w = new Set(js(x.want)), od = new Set(js(x.off_dow)), wd = new Set(js(x.want_dow));
        for (let d = 1; d <= N; d++) {
          const dw = (first + d - 1) % 7;
          if (o.has(d) || od.has(dw)) off[d]++;
          else if (w.has(d) || wd.has(dw)) want[d]++;
        }
      });
      out.counts = { off, want };
    }
    if (m.role === 'chief') {
      out.all = q(`SELECT m.id memberId, m.display_name, m.person_name, m.role, op.off_max, op.want_max, op.off_dow_max, op.want_dow_max, op.level, op.weight, op.max_duty, r.* FROM memberships m
                   LEFT JOIN requests r ON r.user_id = m.user_id AND r.period_id = ?
                   LEFT JOIN org_people op ON op.member_id = m.id
                   WHERE m.org_id = ? AND m.status = 'active' ORDER BY op.sort IS NULL, op.sort, m.display_name`).all(p.id, org.id)
        .map(x => ({ memberId: x.memberId, displayName: x.display_name, personName: x.person_name, role: x.role, level: x.level, weight: x.weight, maxDuty: x.max_duty, offMax: x.off_max, wantMax: x.want_max, offDowMax: x.off_dow_max, wantDowMax: x.want_dow_max, request: x.updated_at ? reqOut(x) : null }));
    }
    return out;
  }));
  r.put('/orgs/:orgId/periods/:periodId/requests/me', auth.requireConsent, h(req => {
    const { org, m, p } = periodFor(req);
    if (p.status !== 'open') throw new HttpError(400, '신청이 마감되었습니다. 바꿀 내용이 있으면 치프에게 알리십시오.', 'closed');
    if (p.deadline && todayKST() > p.deadline) throw new HttpError(400, '마감일({d})이 지났습니다. 치프에게 알리십시오.', 'deadline', { d: p.deadline });
    const at = opensAt(org, p, levelOfMember(m.id));
    if (at && todayKST() < at) throw new HttpError(400, '{d}부터 신청할 수 있습니다.', 'notyet', { d: at });
    const N = daysInMonth(p.year, p.month), b = req.body || {};
    const off = dayList(b.off, N, N), want = dayList(b.want, N, N);
    if (off.some(d => want.includes(d))) throw new HttpError(400, '같은 날을 휴무와 당직 희망으로 함께 고를 수 없습니다.');
    const P = personOf(m.id);
    if (P && P.off_max != null && off.length > P.off_max) throw new HttpError(400, '휴무 희망은 최대 {n}일까지 고를 수 있습니다.', 'limit', { n: P.off_max });
    if (P && P.want_max != null && want.length > P.want_max) throw new HttpError(400, '당직 희망은 최대 {n}일까지 고를 수 있습니다.', 'limit', { n: P.want_max });
    const offDow = dowList(b.offDow), wantDow = dowList(b.wantDow);
    if (offDow.some(d => wantDow.includes(d))) throw new HttpError(400, '같은 요일을 휴무와 당직 희망으로 함께 고를 수 없습니다.');
    if (P && P.off_dow_max != null && offDow.length > P.off_dow_max) throw new HttpError(400, '휴무 희망 요일은 최대 {n}개까지 고를 수 있습니다.', 'limit', { n: P.off_dow_max });
    if (P && P.want_dow_max != null && wantDow.length > P.want_dow_max) throw new HttpError(400, '당직 희망 요일은 최대 {n}개까지 고를 수 있습니다.', 'limit', { n: P.want_dow_max });
    q(`INSERT INTO requests (period_id, user_id, off, want, off_dow, want_dow, note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(period_id, user_id) DO UPDATE SET off = excluded.off, want = excluded.want, off_dow = excluded.off_dow, want_dow = excluded.want_dow, note = excluded.note, updated_at = excluded.updated_at, checked_at = NULL`)
      .run(p.id, req.user.id, JSON.stringify(off), JSON.stringify(want), JSON.stringify(offDow), JSON.stringify(wantDow), cleanText(b.note, L.noteChars), now());
    audit(req, 'request.save', { orgId: org.id, data: { period: p.id, off: off.length, want: want.length, offDow: offDow.length, wantDow: wantDow.length } });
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
  // 사전 공개본: 마지막 확정본보다 새 버전이면서 preview = 1 인 것(없으면 null)
  const previewOf = p => {
    const pub = q('SELECT MAX(version) v FROM schedules WHERE period_id = ? AND published = 1').get(p.id).v || 0;
    return q('SELECT s.*, u.name author FROM schedules s LEFT JOIN users u ON u.id = s.created_by WHERE period_id = ? AND preview = 1 AND version > ? ORDER BY version DESC LIMIT 1').get(p.id, pub) || null;
  };
  r.get('/orgs/:orgId/periods/:periodId/schedule', auth.requireConsent, h(req => {
    const { m, p } = periodFor(req);
    const row = m.role === 'chief'
      ? q('SELECT s.*, u.name author FROM schedules s LEFT JOIN users u ON u.id = s.created_by WHERE period_id = ? ORDER BY version DESC LIMIT 1').get(p.id)
      : q('SELECT s.*, u.name author FROM schedules s LEFT JOIN users u ON u.id = s.created_by WHERE period_id = ? AND published = 1 ORDER BY version DESC LIMIT 1').get(p.id);
    const pv = previewOf(p);
    const out = row ? { version: row.version, share: row.share, published: !!row.published, at: row.created_at, author: row.author || '' } : { version: 0 };
    out.preview = pv ? { version: pv.version, share: pv.share, at: pv.created_at, author: pv.author || '' } : null;
    return out;
  }));
  r.post('/orgs/:orgId/periods/:periodId/schedule', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req, { chief: true });
    const share = String((req.body && req.body.share) || '');
    if (!/^[A-Za-z0-9_-]{10,}$/.test(share) || share.length > L.shareChars) throw new HttpError(400, '당직표 형식이 올바르지 않습니다.');
    // 공유 형식의 연월이 기간과 같은지 확인 (다른 달 결과를 잘못 올리는 실수 방지)
    let f;
    try { f = Buffer.from(share, 'base64url').toString('utf8').split('~'); } catch { f = []; }
    if (!['1', '2'].includes(f[0]) || Number(f[1]) !== p.year || Number(f[2]) !== p.month) throw new HttpError(400, '{y}년 {m}월 당직표가 아닙니다.', 'month', { y: p.year, m: p.month });
    const publish = !!(req.body && req.body.publish), preview = !publish && !!(req.body && req.body.preview);
    const v = (q('SELECT MAX(version) v FROM schedules WHERE period_id = ?').get(p.id).v || 0) + 1;
    db.transaction(() => {
      q('INSERT INTO schedules (period_id, version, share, published, preview, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run(p.id, v, share, publish ? 1 : 0, preview ? 1 : 0, now(), req.user.id);
      if (publish) q("UPDATE periods SET status = 'published' WHERE id = ?").run(p.id);
      q('DELETE FROM schedules WHERE period_id = ? AND version <= ? AND published = 0').run(p.id, v - 10); // 오래된 초안 정리
    })();
    audit(req, publish ? 'schedule.publish' : preview ? 'schedule.preview' : 'schedule.draft', { orgId: org.id, data: { period: p.id, version: v } });
    return { version: v, published: publish, preview };
  }));
  // 치프: 사전 공개 끝내기(구성원 화면에서 초안을 내림. 의견은 남음)
  r.delete('/orgs/:orgId/periods/:periodId/schedule/preview', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req, { chief: true });
    q('UPDATE schedules SET preview = 0 WHERE period_id = ? AND published = 0').run(p.id);
    audit(req, 'schedule.unpreview', { orgId: org.id, data: { period: p.id } });
    return { ok: true };
  }));

  // ---------- 사전 공개 의견 ----------
  // 공개 의견은 소속 구성원 모두가, 비공개(치프에게만) 의견은 쓴 사람과 치프만 봅니다.
  const COMMENT_MAX = 500, COMMENTS_PER_USER = 50;
  r.get('/orgs/:orgId/periods/:periodId/comments', auth.requireConsent, h(req => {
    const { org, m, p } = periodFor(req), chief = m.role === 'chief', pv = previewOf(p);
    const list = q(`SELECT c.*, COALESCE(mm.person_name, mm.display_name, u.name) name, mm.role FROM schedule_comments c
                    LEFT JOIN users u ON u.id = c.user_id
                    LEFT JOIN memberships mm ON mm.user_id = c.user_id AND mm.org_id = ?
                    WHERE c.period_id = ? AND (c.private = 0 OR c.user_id = ? OR ?) ORDER BY c.id`).all(org.id, p.id, req.user.id, chief ? 1 : 0)
      .map(x => ({ id: x.id, name: x.name || '', chief: x.role === 'chief', mine: x.user_id === req.user.id, version: x.version, day: x.day, body: x.body, private: !!x.private, at: x.created_at }));
    const out = { comments: list, open: !!pv, version: pv ? pv.version : 0 };
    if (pv) {
      const acks = q(`SELECT COALESCE(mm.person_name, mm.display_name) name, a.user_id FROM schedule_acks a
                      JOIN memberships mm ON mm.user_id = a.user_id AND mm.org_id = ? AND mm.status = 'active'
                      WHERE a.period_id = ? AND a.version = ?`).all(org.id, p.id, pv.version);
      const total = q("SELECT COUNT(*) n FROM memberships WHERE org_id = ? AND status = 'active' AND role != 'chief'").get(org.id).n;
      out.acks = { count: acks.length, total, me: acks.some(a => a.user_id === req.user.id) };
      if (chief) out.acks.names = acks.map(a => a.name);
    }
    return out;
  }));
  r.post('/orgs/:orgId/periods/:periodId/comments', auth.requireConsent, h(req => {
    const { org, p } = periodFor(req), pv = previewOf(p), b = req.body || {};
    if (!pv) throw new HttpError(400, '사전 공개 중인 당직표가 없어 의견을 남길 수 없습니다.', 'nopreview');
    const body = cleanText(b.body, COMMENT_MAX);
    if (!body) throw new HttpError(400, '의견 내용을 입력하십시오.');
    let day = null;
    if (b.day != null && b.day !== '') {
      day = Number(b.day);
      if (!Number.isInteger(day) || day < 1 || day > daysInMonth(p.year, p.month)) throw new HttpError(400, '날짜가 올바르지 않습니다.');
    }
    if (q('SELECT COUNT(*) n FROM schedule_comments WHERE period_id = ? AND user_id = ?').get(p.id, req.user.id).n >= COMMENTS_PER_USER)
      throw new HttpError(400, '한 달에 남길 수 있는 의견은 {n}개까지입니다.', 'commentmax', { n: COMMENTS_PER_USER });
    const id = q('INSERT INTO schedule_comments (period_id, user_id, version, day, body, private, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(p.id, req.user.id, pv.version, day, body, b.private ? 1 : 0, now()).lastInsertRowid;
    audit(req, 'comment.add', { orgId: org.id, data: { period: p.id, version: pv.version, private: !!b.private } });
    return { id };
  }));
  r.delete('/orgs/:orgId/periods/:periodId/comments/:commentId', auth.requireConsent, h(req => {
    const { m, p } = periodFor(req);
    const c = q('SELECT * FROM schedule_comments WHERE id = ? AND period_id = ?').get(intParam(req.params.commentId), p.id);
    if (!c) throw new HttpError(404, '의견을 찾을 수 없습니다.');
    if (c.user_id !== req.user.id && m.role !== 'chief') throw new HttpError(403, '내가 쓴 의견만 지울 수 있습니다.');
    q('DELETE FROM schedule_comments WHERE id = ?').run(c.id);
    return { ok: true };
  }));
  // 구성원: 사전 공개본에 '이의 없음' 표시(ok: false 면 취소)
  r.post('/orgs/:orgId/periods/:periodId/ack', auth.requireConsent, h(req => {
    const { p } = periodFor(req), pv = previewOf(p);
    if (!pv) throw new HttpError(400, '사전 공개 중인 당직표가 없습니다.', 'nopreview');
    if (req.body && req.body.ok === false) q('DELETE FROM schedule_acks WHERE period_id = ? AND user_id = ?').run(p.id, req.user.id);
    else q(`INSERT INTO schedule_acks (period_id, user_id, version, at) VALUES (?, ?, ?, ?)
            ON CONFLICT(period_id, user_id) DO UPDATE SET version = excluded.version, at = excluded.at`).run(p.id, req.user.id, pv.version, now());
    return { ok: true };
  }));

  // 치프: 활동 기록 (최근 100건)
  r.get('/orgs/:orgId/audit', auth.requireConsent, h(req => {
    const { org } = orgFor(req, { chief: true });
    return q('SELECT a.at, a.action, a.data, u.name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.org_id = ? ORDER BY a.id DESC LIMIT 100').all(org.id)
      .map(x => ({ at: x.at, action: x.action, by: x.name || '', data: x.data ? JSON.parse(x.data) : null }));
  }));

  return r;
};
