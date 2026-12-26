#!/usr/bin/env bash
# 팀 모드 서버 배포 번들을 만듭니다. GitHub Actions 가 만들어 team-release 가지에 올리고, 서버는 풀어서 실행만 합니다.
#   server/scripts/build-release.sh [outdir]
# 번들: server.js src/ migrations/ scripts/db-tool.js deploy/ package.json node_modules/ public/index.html RELEASE
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:-release}
case "$OUT" in /|.|..|"") echo "refusing outdir '$OUT'" >&2; exit 1 ;; esac
rm -rf "$OUT"; mkdir -p "$OUT/public" "$OUT/scripts"
cp -a server.js package.json package-lock.json src migrations deploy "$OUT"/
cp scripts/db-tool.js "$OUT/scripts/"
cp ../index.html "$OUT/public/index.html"
cp ../sitemap.xml ../llms.txt "$OUT/public/"   # 검색 엔진용(v1.45: 공식 주소가 팀 서버)
(cd "$OUT" && npm ci --omit=dev --no-audit --no-fund --ignore-scripts=false >/dev/null)
PLAT=$(node -p 'process.platform + "-" + process.arch')
node -e 'require(require.resolve("better-sqlite3", { paths: [process.argv[1]] }))' "$PWD/$OUT"
rm -f "$OUT/package-lock.json"
rm -rf "$OUT"/node_modules/better-sqlite3/deps "$OUT"/node_modules/better-sqlite3/src # 빌드용 C 소스는 실행에 필요 없음
node -e 'require(require.resolve("better-sqlite3", { paths: [process.argv[1]] }))' "$PWD/$OUT"
cat > "$OUT/RELEASE" <<INFO
commit=$(git rev-parse HEAD 2>/dev/null || echo unknown)
built=$(date -u +%Y-%m-%dT%H:%M:%SZ)
node_abi=$(node -p process.versions.modules)
node=$(node -v)
platform=$PLAT
INFO
echo "release bundle: $OUT ($(du -sh "$OUT" | cut -f1))"
