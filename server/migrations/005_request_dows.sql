-- 005: 요일 신청과 사람별 요일 한도
-- requests.off_dow / want_dow: 휴무 희망 요일·당직 희망 요일 (0=일 … 6=토의 JSON 배열)
-- org_people.off_dow_max / want_dow_max: 고를 수 있는 요일 수의 최대 (NULL 이면 제한 없음)
ALTER TABLE requests ADD COLUMN off_dow TEXT NOT NULL DEFAULT '[]';
ALTER TABLE requests ADD COLUMN want_dow TEXT NOT NULL DEFAULT '[]';
ALTER TABLE org_people ADD COLUMN off_dow_max INTEGER;
ALTER TABLE org_people ADD COLUMN want_dow_max INTEGER;
