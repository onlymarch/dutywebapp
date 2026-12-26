-- 레벨별 신청 시작일. JSON 배열 [레벨1, 레벨2, 레벨3, 레벨4], 항목 = [개월, 일](대상 달 n개월 전 d일부터) 또는 null(제한 없음). 예전 형식 정수(1일 며칠 전)도 읽음
ALTER TABLE orgs ADD COLUMN level_lead TEXT;
