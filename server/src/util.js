const crypto = require('crypto');
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
// 초대 코드: 영문 2자 + 숫자 2자(예: AB12). 사람이 기억하기 쉽게 짧게 하고, 대신
//   ① 48시간만 유효 ② 틀린 코드는 계정·IP마다 1시간 10번까지 ③ 로그인해야 조회 — 로 대입을 막습니다.
// 영문은 I·O를 뺀 24자, 숫자는 0~9(자리가 정해져 있어 O/0이 헷갈리지 않음). 경우의 수 24²×10² = 57,600
const CODE_L = 'ABCDEFGHJKLMNPQRSTUVWXYZ', CODE_D = '0123456789';
/** 입력한 코드 정리: 'abc-234', 'ABC 234' → 'ABC234' */
const normCode = v => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20);
function inviteCode() {
  const pick = abc => abc[crypto.randomInt(abc.length)];
  return pick(CODE_L) + pick(CODE_L) + pick(CODE_D) + pick(CODE_D);
}
function parseCookies(h) {
  const out = {};
  for (const part of String(h || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}
// message 는 한국어 문구 틀('{n}' 자리표시 가능), params 는 그 값. 응답에는 채운 문구(error)와 틀(msg)·값(params)을 함께 보내
// 클라이언트가 틀을 번역 사전으로 바꾼 뒤 값을 채울 수 있게 합니다.
class HttpError extends Error {
  constructor(status, message, code, params) {
    super(params ? message.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : message);
    this.status = status; this.code = code; this.template = message; this.params = params || null;
  }
}
// 한 줄 글: 제어문자 제거, 앞뒤 공백 정리, 길이 제한
function cleanText(v, max) {
  return String(v == null ? '' : v).normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
// 한국 시각 오늘 날짜 'YYYY-MM-DD'
function todayKST(now = Date.now()) { return new Date(now + 9 * 3600e3).toISOString().slice(0, 10); }
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** 날짜 문자열을 YYYY-MM-DD로 맞춥니다. 2027-1-5, 2027.01.05, 2027/1/5도 받습니다. 없는 날짜(2027-2-30)나 다른 형식은 null */
function normDate(v) {
  const m = /^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})$/.exec(String(v == null ? '' : v).trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
module.exports = { sha256, randomToken, inviteCode, normCode, parseCookies, HttpError, cleanText, todayKST, daysInMonth, normDate };
