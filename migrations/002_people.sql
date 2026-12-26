-- 002: 치프가 등록하는 구성원 명단(가입 가능한 이름)과 사람별 신청 한도.
-- 초대 코드로는 아무 이름으로나 가입 신청 가능(치프가 승인하면 명단에 추가·연결).
-- 소속 찾기로 가입할 때는 이 명단에 있고 아직 아무도 쓰지 않은 이름이어야 합니다.
-- level / weight / max_duty: 앱 명단의 레벨·가중치·월 최대(없으면 NULL). 치프가 '홍길동[2,1.5,8]'처럼 입력.
--   신청을 명단에 반영할 때 같은 이름의 근무자에게 적용
-- off_max / want_max: 휴무 희망·당직 희망으로 고를 수 있는 최대 일수 (NULL 이면 제한 없음)
-- member_id: 이 이름으로 가입(신청)한 구성원. 구성원 기록이 지워지면 비워져 다시 쓸 수 있게 됨
CREATE TABLE org_people (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id      INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name        TEXT NOT NULL COLLATE NOCASE,
  off_max     INTEGER,
  want_max    INTEGER,
  level       INTEGER,                         -- 앱 명단의 레벨(1~4)
  weight      REAL,                            -- 앱 명단의 가중치(0.1~10)
  max_duty    INTEGER,                         -- 앱 명단의 월 최대 당직 수(0~31)
  member_id   INTEGER UNIQUE REFERENCES memberships(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL,
  UNIQUE (org_id, name)
);

-- 이미 있는 구성원(승인됨·승인 대기)의 이름을 명단으로 옮기고 연결합니다. 이름이 겹치면 먼저 승인된 사람에게 연결합니다.
INSERT OR IGNORE INTO org_people (org_id, name, member_id, created_at)
  SELECT org_id, COALESCE(NULLIF(TRIM(person_name), ''), display_name), id, created_at FROM memberships
  WHERE status IN ('active', 'pending') ORDER BY (status = 'active') DESC, id;

-- 소속 찾기: 초대 코드가 없는 사람이 소속 이름 일부로 검색해 가입을 신청할 수 있게 할지 (치프가 끌 수 있음)
ALTER TABLE orgs ADD COLUMN searchable INTEGER NOT NULL DEFAULT 1;
