const crypto = require('crypto');
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
// 초대 코드: 헷갈리는 글자(0 O 1 I L)를 뺀 6자(사람이 기억·입력하기 쉽게). 경우의 수 31^6 ≈ 8.9×10^8
// 코드만으로는 가입되지 않고(치프 승인 필요), 조회는 로그인 + 사람당 10분 30회로 제한하므로 대입으로 찾기 어렵습니다.
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/** 입력한 코드 정리: 'abc-234', 'ABC 234' → 'ABC234' */
const normCode = v => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20);
function inviteCode(n = 6) {
  const b = crypto.randomBytes(n); let s = '';
  for (let i = 0; i < n; i++) s += CODE_ABC[b[i] % CODE_ABC.length];
  return s;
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
