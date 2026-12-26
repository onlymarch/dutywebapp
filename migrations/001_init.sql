-- 001: 첫 구조. 개인정보는 최소로: 로그인 계정 식별자, 표시 이름, 소속 안 이름, 휴무 신청 날짜만 저장합니다.
-- 이메일·전화·프로필 사진은 받지 않습니다.
CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  provider      TEXT NOT NULL,                 -- kakao | google | dev
  provider_uid  TEXT NOT NULL,                 -- 카카오 회원번호 / 구글 sub
  name          TEXT NOT NULL,                 -- 화면에 보이는 이름 (본인이 바꿀 수 있음)
  consented_at  INTEGER,                       -- 개인정보 수집·이용 동의 시각 (없으면 소속 기능을 못 씀)
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER,
  UNIQUE (provider, provider_uid)
);

CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE orgs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  invite_code  TEXT NOT NULL UNIQUE,
  created_at   INTEGER NOT NULL
);

-- 소속 구성원. role: chief(치프) | member. status: pending(승인 대기) | active | rejected
CREATE TABLE memberships (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id        INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          TEXT NOT NULL DEFAULT 'member',
  status        TEXT NOT NULL DEFAULT 'pending',
  display_name  TEXT NOT NULL,                 -- 가입 신청 때 적은 이름 (소속 안에서 보이는 이름)
  person_name   TEXT,                          -- 치프가 연결한 명단(프로필)의 이름
  note          TEXT,                          -- 가입 신청 메모
  created_at    INTEGER NOT NULL,
  decided_at    INTEGER,
  UNIQUE (org_id, user_id)
);
CREATE INDEX idx_memberships_user ON memberships(user_id);

-- 치프들이 함께 쓰는 명단·설정 (앱의 프로필 저장 형식 그대로, JSON)
CREATE TABLE org_profiles (
  org_id      INTEGER PRIMARY KEY REFERENCES orgs(id) ON DELETE CASCADE,
  data        TEXT NOT NULL,
  updated_at  INTEGER NOT NULL,
  updated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL
);

-- 월별 신청 기간. status: open(입력 중) | closed(마감) | published(확정·공개)
CREATE TABLE periods (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id      INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  year        INTEGER NOT NULL,
  month       INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open',
  deadline    TEXT,                            -- YYYY-MM-DD (한국 시각 기준 그날까지 입력 가능)
  note        TEXT,
  created_at  INTEGER NOT NULL,
  UNIQUE (org_id, year, month)
);

-- 구성원의 신청. off: 휴무 희망일(앱의 제외일), want: 당직 희망일(앱의 희망일). 날짜는 일(day) 숫자 배열 JSON
CREATE TABLE requests (
  period_id   INTEGER NOT NULL REFERENCES periods(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  off         TEXT NOT NULL DEFAULT '[]',
  want        TEXT NOT NULL DEFAULT '[]',
  note        TEXT,
  updated_at  INTEGER NOT NULL,
  checked_at  INTEGER,                         -- 치프가 확인한 시각 (신청을 고치면 지워짐)
  PRIMARY KEY (period_id, user_id)
);

-- 확정본. share: 앱의 공유 형식(#s= 뒤 문자열). 버전마다 한 행
CREATE TABLE schedules (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  period_id   INTEGER NOT NULL REFERENCES periods(id) ON DELETE CASCADE,
  version     INTEGER NOT NULL,
  share       TEXT NOT NULL,
  published   INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (period_id, version)
);

-- 활동 기록: 누가 무엇을 했는지 (승인, 확정, 탈퇴 등). 탈퇴하면 user_id 는 비움
CREATE TABLE audit_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  at       INTEGER NOT NULL,
  user_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  org_id   INTEGER REFERENCES orgs(id) ON DELETE CASCADE,
  action   TEXT NOT NULL,
  data     TEXT
);
CREATE INDEX idx_audit_org ON audit_log(org_id, at);
