// 구성원용 사용법 영상 렌더러(세로 1080×1920, 30fps, 무음 — 음성은 member-narrate.py mix)
// 사용: node promo/member-render.js preview "3,10.5,20"   → promo/member/prev_<t>.jpg
//       node promo/member-render.js full                   → assets/member-guide-ko.mp4
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
(async () => {
  const mode = process.argv[2] || 'preview';
  const manifest = fs.readFileSync(path.join(__dirname, 'member', 'ko', 'manifest.json'), 'utf8');
  const timing = fs.readFileSync(path.join(__dirname, 'member', 'timing.json'), 'utf8');
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('pageerror', e.message));
  await p.addInitScript(`window.MANIFEST=${manifest};window.TIMING=${timing};`);
  await p.goto('file://' + __dirname + '/member.html'); await p.waitForLoadState('networkidle');
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
  const seek = t => p.evaluate(t => { document.getAnimations().forEach(a => { a.pause(); a.currentTime = t * 1000; }); }, t);
  if (mode === 'preview'){
    for (const t of (process.argv[3] || '').split(',').filter(Boolean).map(Number)){ await seek(t); await p.screenshot({ path: path.join(__dirname, 'member', `prev_${t}.jpg`), type: 'jpeg', quality: 80 }); }
  } else {
    const FPS = 30, DUR = JSON.parse(timing).total, N = Math.round(FPS * DUR), out = path.resolve(__dirname, '..', 'assets', 'member-guide-ko.mp4');
    const ff = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'inherit'] });
    for (let i = 0; i < N; i++){ await seek(i / FPS); const buf = await p.screenshot({ type: 'jpeg', quality: 92 }); if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r)); if (i % 300 === 0) process.stdout.write(i + ' '); }
    ff.stdin.end(); await new Promise(r => ff.on('close', r)); console.log('\ndone', out);
  }
  await b.close();
})();
