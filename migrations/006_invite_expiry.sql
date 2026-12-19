-- 초대 코드 유효기간(48시간). 이미 있는 코드는 이 변경을 적용한 때부터 48시간 동안 쓸 수 있음
ALTER TABLE orgs ADD COLUMN invite_expires_at INTEGER;
UPDATE orgs SET invite_expires_at = (CAST(strftime('%s', 'now') AS INTEGER) + 172800) * 1000;
