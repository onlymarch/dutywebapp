-- 레벨별 신청 시작일: 대상 달 1일 며칠 전부터 신청할 수 있는지. JSON 배열 [레벨1, 레벨2, 레벨3, 레벨4], null = 제한 없음
ALTER TABLE orgs ADD COLUMN level_lead TEXT;
