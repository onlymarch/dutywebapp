-- 003: 구성원 명단의 순서(치프가 끌어서 바꿈). 작은 수가 위. 기존 행은 등록 순서대로
ALTER TABLE org_people ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
UPDATE org_people SET sort = id;
