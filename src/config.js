// 설정: 환경변수(/etc/dutyteam/env, systemd EnvironmentFile)에서 읽습니다. 저장소에는 비밀값을 두지 않습니다.
const path = require('path');
const env = process.env;
const isProd = env.NODE_ENV === 'production';

const config = {
  isProd,
  host: env.HOSTNAME_BIND || '127.0.0.1',
  port: Number(env.PORT || 3300),
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3300}`).replace(/\/$/, ''),
  // 앱 화면(index.html)이 있는 폴더. 배포 번들에서는 public/
  staticDir: path.resolve(env.STATIC_DIR || path.join(__dirname, '..', 'public')),
  // index.html 외의 파일(영상·그림·sitemap 등)은 공개 사이트로 넘깁니다.
  publicSite: (env.PUBLIC_SITE || 'https://onlymarch.net/app/duty/').replace(/\/?$/, '/'),
  databasePath: path.resolve(env.DATABASE_PATH || path.join(env.DATA_DIR || path.join(__dirname, '..', 'data'), 'dutyteam.db')),
  kakaoRestKey: env.KAKAO_REST_API_KEY || '',
  kakaoClientSecret: env.KAKAO_CLIENT_SECRET || '',
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',
  contact: env.CONTACT_EMAIL || 'onlymarch+dutyweb@gmail.com',
  sessionDays: Number(env.SESSION_DAYS || 60),
  inactiveDays: Math.max(30, Number(env.INACTIVE_DAYS) || 90),   // 최소 30일. 이 기간 접속하지 않은 계정과 정보는 자동 삭제
  cookieSecure: env.COOKIE_SECURE === '1' || isProd,
  // 개발용 가짜 로그인. production 에서는 항상 꺼집니다.
  devLogin: !isProd && env.DEV_LOGIN === '1',
  limits: { orgsPerUser: 10, membersPerOrg: 300, profileBytes: 512 * 1024, shareChars: 20000, noteChars: 300, nameChars: 40 },
};
module.exports = config;
