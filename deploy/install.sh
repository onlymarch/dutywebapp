#!/usr/bin/env bash
# dutyteam(당직배정 웹앱 팀 모드) 처음 설치. 이미 Caddy·Node 22 가 있는 공유 서버용(본보기: marchvoca).
# 다른 사이트(gschool, marchvoca, flagway, onlymarch.net)는 건드리지 않습니다. Caddy 는 validate 통과 뒤에만 reload 합니다.
#
#   cd /tmp && git clone --depth 1 https://github.com/onlymarch/dutywebapp.git dutyteam-setup
#   sudo bash /tmp/dutyteam-setup/server/deploy/install.sh
# 옵션(환경변수): DT_DOMAIN=duty.onlymarch.net  DT_PORT=3300  DT_SKIP_CADDY=1
# 같은 명령을 다시 실행해도 됩니다. 이미 있는 설정 파일과 DB는 그대로 둡니다.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=$PWD # 저장소의 server/

DOMAIN=${DT_DOMAIN:-duty.onlymarch.net}
PORT=${DT_PORT:-3300}
APP_DIR=/var/www/$DOMAIN
ETC=/etc/dutyteam
DATA=/var/lib/dutyteam
APP_USER=dutyteam
SITE_FILE=/etc/caddy/sites/$DOMAIN.caddy

step() { echo; echo "== $* =="; }
die() { echo "오류: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "sudo bash server/deploy/install.sh 로 실행하세요."
[ -f "$SRC/deploy/dutyteam" ] || die "저장소 안에서 실행하세요."

step "1/7 서버 확인"
for c in node git curl tar flock runuser systemctl gzip; do command -v "$c" >/dev/null || die "$c 이(가) 없습니다."; done
[ "$(node -p 'process.versions.node.split(".")[0]')" = 22 ] || die "Node 22 가 필요합니다 (현재 $(node -v))."
[ "$(command -v node)" = /usr/bin/node ] || die "systemd 서비스는 /usr/bin/node 를 씁니다 (현재 $(command -v node))."
if [ "${DT_SKIP_CADDY:-0}" != 1 ]; then
  command -v caddy >/dev/null && systemctl is-active -q caddy || die "caddy 가 실행 중이 아닙니다."
  grep -Eq '^[[:space:]]*import[[:space:]]+/etc/caddy/sites/\*\.caddy' /etc/caddy/Caddyfile || die "/etc/caddy/Caddyfile 에 'import /etc/caddy/sites/*.caddy' 가 없습니다."
fi
if ss -ltnH "sport = :$PORT" 2>/dev/null | grep -q .; then
  [ -L "$APP_DIR/current" ] || die "포트 $PORT 을(를) 다른 프로그램이 씁니다(sudo ss -ltnp | grep :$PORT). 포트 대장을 확인하세요."
fi
echo "Node $(node -v), 포트 $PORT OK"
AVAIL=$(free -m | awk '/^Mem:/ {print $7}')
echo "메모리 사용 가능 ${AVAIL} MB (이 서비스 상한 192 MB)"
if [ "${AVAIL:-0}" -lt 200 ] && [ "${DT_FORCE_LOWMEM:-0}" != 1 ]; then
  die "사용 가능 메모리가 200 MB 미만입니다. 서버 운영 표준매뉴얼 12.4절대로 서버를 먼저 키우세요. (그래도 진행: DT_FORCE_LOWMEM=1)"
fi

step "2/7 폴더·사용자"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --no-create-home --shell /usr/sbin/nologin "$APP_USER"
install -d -m 755 -o root -g root "$APP_DIR" "$APP_DIR/releases"
install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$DATA"
install -d -m 750 -o root -g "$APP_USER" "$ETC"
install -d -m 700 -o root -g root /var/lib/dutyteam-deploy /var/backups/dutyteam
echo "코드 $APP_DIR, 데이터 $DATA, 설정 $ETC, 백업 /var/backups/dutyteam"

step "3/7 설정 파일 $ETC/env"
if [ -f "$ETC/env" ]; then echo "이미 있습니다. 그대로 둡니다."; else
  umask 027
  cat >"$ETC/env" <<ENV
# dutyteam 설정. 한 줄에 KEY=값, 따옴표 없이. 고친 뒤: sudo systemctl restart dutyteam
# 비밀값은 sudo dutyteam set-env KEY 로 넣으면 화면에 보이지 않습니다.
NODE_ENV=production
TZ=Asia/Seoul
HOSTNAME_BIND=127.0.0.1
PORT=$PORT
BASE_URL=https://$DOMAIN
COOKIE_SECURE=1
DATABASE_PATH=$DATA/dutyteam.db
CONTACT_EMAIL=onlymarch+dutyweb@gmail.com
# 카카오: developers.kakao.com → 앱 → REST API 키, 보안 → Client Secret. Redirect URI: https://$DOMAIN/auth/kakao/callback
# KAKAO_REST_API_KEY=
# KAKAO_CLIENT_SECRET=
# 구글: console.cloud.google.com → OAuth 클라이언트(웹). 승인된 리디렉션 URI: https://$DOMAIN/auth/google/callback
# GOOGLE_CLIENT_ID=
# GOOGLE_CLIENT_SECRET=
ENV
  umask 022
  echo "만들었습니다. 로그인 키는 설치 뒤 sudo dutyteam set-env 로 넣습니다."
fi
chown root:"$APP_USER" "$ETC/env"; chmod 640 "$ETC/env"
echo "REPO=https://github.com/onlymarch/dutywebapp.git" >"$ETC/repo.conf"
git ls-remote https://github.com/onlymarch/dutywebapp.git refs/heads/team-release | grep -q . ||
  die "team-release 가지가 아직 없습니다. GitHub Actions(팀 서버 CI / 배포)가 main 에서 성공한 뒤 다시 실행하세요."

step "4/7 관리 명령·서비스 등록"
bash "$SRC/deploy/dutyteam" install-tooling "$SRC"
echo "/usr/local/sbin/dutyteam, systemd 서비스 등록"

step "5/7 첫 배포 (GitHub Actions 가 만든 번들)"
dutyteam deploy --force

step "6/7 Caddy 사이트 추가"
if [ "${DT_SKIP_CADDY:-0}" = 1 ]; then echo "건너뜀. 127.0.0.1:$PORT 로 연결하세요."; else
  CF=$({ curl -fsS --max-time 10 https://www.cloudflare.com/ips-v4 && echo && curl -fsS --max-time 10 https://www.cloudflare.com/ips-v6; } 2>/dev/null | grep -E '^[0-9a-fA-F:.]+/[0-9]+$' | tr '\n' ' ' || true)
  if [ "$(echo "$CF" | wc -w)" -lt 10 ]; then
    CF="173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32"
  fi
  NEW=$(mktemp)
  sed -e "s#__DOMAIN__#$DOMAIN#g" -e "s#__PORT__#$PORT#g" -e "s#__CF_RANGES__#${CF% }#" "$SRC/deploy/caddy-site.caddy" >"$NEW"
  BAK=""
  if [ -f "$SITE_FILE" ]; then BAK="$ETC/caddy-site.bak-$(date +%Y%m%d-%H%M%S)"; cp -p "$SITE_FILE" "$BAK"; fi
  install -m 644 "$NEW" "$SITE_FILE"; rm -f "$NEW"
  VALIDATE=(caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile)
  if id caddy >/dev/null 2>&1; then VALIDATE=(runuser -u caddy -- "${VALIDATE[@]}"); fi
  if ! "${VALIDATE[@]}" >/tmp/dutyteam-caddy-validate.log 2>&1; then
    if [ -n "$BAK" ]; then cp -p "$BAK" "$SITE_FILE"; else rm -f "$SITE_FILE"; fi
    tail -n 20 /tmp/dutyteam-caddy-validate.log
    die "Caddy 설정 검사 실패. 사이트 파일을 되돌렸고 Caddy 는 바꾸지 않았습니다."
  fi
  systemctl reload caddy
  echo "$SITE_FILE 추가, validate 통과, reload 완료 (다른 사이트는 그대로)"
fi

step "7/7 도메인 확인"
MYIP=$(curl -fsS --max-time 5 https://checkip.amazonaws.com 2>/dev/null | tr -d '[:space:]' || true)
DNSIP=$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1 {print $1}' || true)
echo "서버 공인 IP: ${MYIP:-확인 불가}, $DOMAIN → ${DNSIP:-없음}"
if [ -n "$DNSIP" ] && [ "$DNSIP" = "$MYIP" ]; then echo "DNS 가 이 서버를 가리킵니다. Caddy 가 인증서를 자동으로 받습니다.";
else echo "주의: $DOMAIN 의 A 레코드를 $MYIP 로 만드세요(Cloudflare 면 처음에는 DNS only). 와일드카드(*)에 기대지 말고 정확한 레코드를 두는 것을 권합니다."; fi

echo
echo "설치 완료."
dutyteam status || true
cat <<DONE

다음 할 일:
  1) 카카오·구글 로그인 키 넣기 (화면에 보이지 않게 입력):
       sudo dutyteam set-env KAKAO_REST_API_KEY
       sudo dutyteam set-env KAKAO_CLIENT_SECRET
       sudo dutyteam set-env GOOGLE_CLIENT_ID
       sudo dutyteam set-env GOOGLE_CLIENT_SECRET
  2) 확인: curl -s http://127.0.0.1:$PORT/api/health   그리고 https://$DOMAIN/
  3) 정리: rm -rf /tmp/dutyteam-setup
자주 쓰는 명령: sudo dutyteam status | logs | deploy | backup | rollback
DONE
