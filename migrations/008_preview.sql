-- 사전 공개: 확정 전에 구성원에게 당직표 초안을 보여 주고 의견을 받음
-- schedules.preview = 1 이면 구성원도 볼 수 있는 초안(확정 아님)
ALTER TABLE schedules ADD COLUMN preview INTEGER NOT NULL DEFAULT 0;

-- 사전 공개한 당직표에 남긴 의견. day: 관련 날짜(없으면 NULL), private = 1 이면 쓴 사람과 치프만 봄
CREATE TABLE schedule_comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  period_id   INTEGER NOT NULL REFERENCES periods(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version     INTEGER NOT NULL,
  day         INTEGER,
  body        TEXT NOT NULL,
  private     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX schedule_comments_period ON schedule_comments (period_id, id);

-- 사전 공개본을 보고 '이의 없음'을 누른 기록. version: 그때 본 초안 버전(새 초안이 나오면 다시 눌러야 함)
CREATE TABLE schedule_acks (
  period_id   INTEGER NOT NULL REFERENCES periods(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version     INTEGER NOT NULL,
  at          INTEGER NOT NULL,
  PRIMARY KEY (period_id, user_id)
);
