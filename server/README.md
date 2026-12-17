# dutyteam — 당직배정 웹앱 팀 모드 서버

치프와 구성원이 함께 쓰는 팀 모드(`https://duty.onlymarch.net`)의 서버입니다. 공개 사이트 `https://onlymarch.net/app/duty/`는 지금처럼 정적 파일로만 동작하며 이 서버와 상관이 없습니다.

| 항목 | 값 |
|---|---|
| 런타임 | Node 22, Express 5, better-sqlite3 (SQLite WAL) |
| 서비스 이름 | `dutyteam` (전용 계정, 로그인 불가) |
| 듣는 주소 | `127.0.0.1:3300` (Caddy 가 HTTPS 로 연결) |
| 코드 | `/var/www/duty.onlymarch.net/releases/<커밋>` + `current` 링크 (3개 보관) |
| 데이터 | `/var/lib/dutyteam/dutyteam.db` |
| 설정 | `/etc/dutyteam/env` (권한 640, 로그인 키 포함) |
| 백업 | `/var/backups/dutyteam` (매일 04:30, 14일 보관) |
| 배포 | `team-release` 브랜치를 2분마다 확인해 받는 방식(pull). 실패하면 이전 버전과 배포 직전 DB 로 자동 복구 |

구성은 노션 「서버 운영 표준매뉴얼」의 규칙(사이트별 Caddy 파일, 127.0.0.1 전용, systemd, 전용 계정, 표준 경로, 번호 붙은 마이그레이션, 로그인 앱은 별도 도메인)을 따릅니다.

## 동작 방식

- 서버는 저장소의 `index.html`을 그대로 보내면서 `<head>`에 `<meta name="duty-team" content="1">`과 `noindex`를 넣습니다. 이 표시가 있을 때만 화면에 **👥 팀** 영역이 나타납니다.
- 영상·이미지 등 나머지 파일은 `https://onlymarch.net/app/duty/`로 보냅니다(302).
- 확정 당직표는 앱의 공유 링크(`#s=`) 형식 그대로 저장하고, 구성원은 기존 공유 화면으로 봅니다.
- 휴무 희망은 그 사람의 **제외일**, 당직 희망은 **희망일**로 명단에 반영합니다(치프가 버튼을 누를 때).
- 로그인: 카카오(`/auth/kakao`), 구글(`/auth/google`). 세션은 DB에 해시로 저장하고 쿠키는 `HttpOnly; Secure; SameSite=Lax`입니다. 쓰기 요청은 Origin 을 확인합니다.
- 이메일·전화번호·사진은 받지 않습니다(카카오 동의 항목: 닉네임만, 구글 범위: `openid profile`).
- 개인정보 처리방침: `/privacy` (한국어·영어).

## 처음 설치 (Lightsail)

설치 전에 확인합니다.

1. **메모리**: 매뉴얼 §12.4 기준으로 여유가 적으면 먼저 인스턴스를 키웁니다. `install.sh`는 사용 가능 메모리가 200 MB 미만이면 멈춥니다(`DT_FORCE_LOWMEM=1`로 무시 가능).
2. **DNS**: `duty.onlymarch.net` A 레코드 → 서버 공인 IP. Cloudflare 를 쓰면 처음에는 *DNS only*로 두고 인증서 발급 뒤 프록시를 켭니다.
3. **카카오 앱** (developers.kakao.com): 플랫폼 Web 에 `https://duty.onlymarch.net`, 카카오 로그인 켜기, Redirect URI `https://duty.onlymarch.net/auth/kakao/callback`, 동의 항목은 닉네임만, 보안 → Client Secret 사용.
4. **구글 OAuth 클라이언트** (console.cloud.google.com): 유형 *웹 애플리케이션*, 승인된 리디렉션 URI `https://duty.onlymarch.net/auth/google/callback`, 동의 화면 범위 `openid`, `profile`.
5. **`team-release` 브랜치**: `main`에 서버나 `index.html`이 바뀌어 올라가면 GitHub Actions(「팀 서버 CI / 배포」)가 테스트·묶음 만들기 뒤 자동으로 만듭니다.

서버에서 실행합니다.

```bash
cd /tmp && git clone --depth 1 https://github.com/onlymarch/dutywebapp.git dutyteam-setup
```

```bash
sudo bash /tmp/dutyteam-setup/server/deploy/install.sh
```

로그인 키는 화면에 보이지 않게 넣습니다(채팅·저장소에 붙이지 마십시오).

```bash
sudo dutyteam set-env KAKAO_REST_API_KEY
```

```bash
sudo dutyteam set-env KAKAO_CLIENT_SECRET
```

```bash
sudo dutyteam set-env GOOGLE_CLIENT_ID
```

```bash
sudo dutyteam set-env GOOGLE_CLIENT_SECRET
```

확인합니다.

```bash
curl -s http://127.0.0.1:3300/api/health
```

설치 옵션(환경 변수): `DT_DOMAIN`(기본 `duty.onlymarch.net`), `DT_PORT`(기본 `3300`), `DT_SKIP_CADDY=1`, `DT_FORCE_LOWMEM=1`.

## 운영 명령

| 명령 | 내용 |
|---|---|
| `sudo dutyteam status` | 서비스·현재 버전·자동 배포·백업 상태 |
| `sudo dutyteam logs [줄 수]` | 최근 로그 |
| `sudo dutyteam deploy [--force]` | 지금 최신 `team-release` 받기 |
| `sudo dutyteam rollback` | 바로 이전 버전으로 (DB 구조가 바뀐 배포면 배포 직전 DB 로) |
| `sudo dutyteam pause` / `resume` | 자동 배포 멈춤 / 다시 켬 |
| `sudo dutyteam backup` | 지금 백업 (`VACUUM INTO` + 무결성 검사) |
| `sudo dutyteam restore <파일> [--yes]` | 백업에서 복원 |
| `sudo dutyteam set-env KEY` | 설정 값 넣기(입력 숨김) 후 재시작 |
| `sudo dutyteam db-stats` | 표별 행 수 |

## 개발

```bash
npm ci
```

```bash
npm run dev
```

`http://localhost:3300`에서 열립니다. `DEV_LOGIN=1`이면 로그인 화면에 개발용 로그인 칸이 나타납니다(운영에서는 `NODE_ENV=production`이라 꺼짐). 데이터는 `server/data/`에 쌓이며 저장소에 올라가지 않습니다.

```bash
npm test
```

저장소 맨 위에서 종단 테스트를 실행합니다.

```bash
node tests/team-e2e.js
```

## 파일

| 경로 | 내용 |
|---|---|
| `server.js` | 시작점 (마이그레이션 → 듣기 → 종료 처리) |
| `src/config.js` | 환경 변수 읽기 |
| `src/db.js` | SQLite 열기·마이그레이션 (`node src/db.js migrate`) |
| `src/auth.js` | 카카오·구글 로그인, 세션, Origin 확인 |
| `src/api.js` | `/api` — 나, 소속, 초대, 구성원, 명단, 기간, 신청, 확정본, 감사 기록 |
| `src/app.js` | Express 구성, 보안 헤더, `index.html` 보내기, 오류 응답 |
| `src/privacy.js` | 개인정보 처리방침 페이지 |
| `migrations/NNN_*.sql` | DB 구조 (번호 순서로 한 번씩 적용) |
| `scripts/build-release.sh` | 배포 묶음 만들기 (CI 에서 사용) |
| `scripts/db-tool.js` | 백업·검사·통계 |
| `deploy/install.sh` | 처음 설치 |
| `deploy/dutyteam` | 운영 명령 (`/usr/local/sbin/dutyteam`) |
| `deploy/systemd/` | 서비스, 자동 배포(2분), 백업(04:30) 단위 |
| `deploy/caddy-site.caddy` | Caddy 사이트 틀 (`/etc/caddy/sites/duty.onlymarch.net.caddy`) |

## 서버가 받는 데이터와 한도

- 사용자: 로그인 제공자, 제공자 식별자, 별명, 동의 시각.
- 소속·구성원: 소속 이름, 초대 코드, 구성원의 소속 내 이름·명단 이름·역할·메모.
- 구성원 명단(`org_people`, 002): 치프가 등록한 가입 가능한 이름, 레벨·가중치·월 최대(이름 뒤 `[레벨,가중치,월최대]`), 사람별 휴무·당직 희망 한도, 그 이름으로 가입한 구성원. 명단 순서(`sort`, 003)는 치프가 끌어서 바꿉니다. 한글이 들어간 이름은 띄어쓰기를 지우고 저장·비교합니다(004가 기존 자료도 정리). 가입 신청은 초대 코드(아무 이름, 승인 때 명단에 추가) 또는 소속 찾기(`GET /api/org-search`, `POST /api/orgs/:id/join`: 명단에 있고 비어 있는 이름만, `orgs.searchable`로 끌 수 있음)로 하며, 어느 쪽이든 치프 승인이 필요합니다.
- 신청: 월별 휴무·당직 희망 날짜와 메모(300자), 치프 확인 시각.
- 확정본: 공유 링크 형식 문자열(이름·배정), 버전.
- 명단: 치프가 [서버에 저장]을 누른 경우에만(512 KB 이하).
- 감사 기록: 누가 언제 무엇을 했는지(로그인, 승인, 공개 등).
- 한도: 1인당 치프 소속 10개, 소속당 300명, 요청 본문 1 MB.
- 탈퇴하면 계정·신청·구성원 기록을 바로 지우고, 혼자 있던 소속도 지웁니다. 다른 구성원이 있는 소속의 유일한 치프는 먼저 치프를 넘겨야 탈퇴할 수 있습니다.
- 소속 하나에서 **나가기**는 그 소속만 정리합니다(혼자 있던 소속이면 그 소속만 지움). 다른 소속은 그대로입니다.
- **미사용 계정 정리**: 마지막 접속(없으면 가입 시각)이 `INACTIVE_DAYS`(기본 90일, 최소 30일)보다 오래된 계정을 서버 시작 때와 6시간마다 지웁니다(`src/purge.js`). 마지막 치프가 지워지면 가장 최근에 접속한 구성원이 치프를 이어받고(감사 기록 `member.auto-chief`), 승인된 구성원이 남지 않은 소속은 함께 지웁니다. 백업에는 최대 14일 남습니다.
