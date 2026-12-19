-- 004: 한글이 들어간 이름의 띄어쓰기를 지움('홍 길동' → '홍길동'). 가입·명단 비교를 띄어쓰기와 무관하게 하려는 것
-- 같은 소속에 이미 붙여 쓴 같은 이름이 있으면 그 행은 그대로 둡니다(UPDATE OR IGNORE)
UPDATE OR IGNORE org_people SET name = REPLACE(name, ' ', '') WHERE name GLOB '*[가-힣]*' AND name LIKE '% %';
UPDATE memberships SET person_name = REPLACE(person_name, ' ', '') WHERE person_name GLOB '*[가-힣]*' AND person_name LIKE '% %';
UPDATE memberships SET display_name = REPLACE(display_name, ' ', '') WHERE display_name GLOB '*[가-힣]*' AND display_name LIKE '% %';
