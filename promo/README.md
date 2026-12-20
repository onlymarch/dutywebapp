# 20-second promo video (motion graphics)

Source for `assets/promo-20s.mp4` (1920×1080, 30 fps, 20 s), the vertical Shorts/Reels version `assets/promo-shorts-20s.mp4` (1080×1920) and `assets/promo-preview.gif`. Both videos share one timeline and one soundtrack.

- `capture.js` — opens the app (`../index.html`) in English and saves real screenshots used in the video (`*.png`, `info.json`). The results scene uses the real values from this run (attempts, time, DFI and metric scores); update the numbers in `index.html` (`METS`, counter targets, "in 0.41 seconds") if they change.
- `index.html` — the motion-graphics page. Every movement is a CSS animation whose delay is an absolute time on the 20 s timeline.
- `music.py` — synthesizes the original soundtrack (`music.wav`) with numpy only — no samples or third-party audio, so there are no licensing issues. A steady background bed (120 BPM, A minor, Am–F–C–G, exactly 10 bars) runs the whole 20 s; short sound effects (pop, click, whoosh, chime) are added only at the moments the video highlights.
- `render.js` — seeks all animations frame by frame (`document.getAnimations()`), screenshots each of the 600 frames, pipes them to ffmpeg, then muxes `music.wav` (loudness-normalised to −14 LUFS, −1 dBTP) into `assets/promo-20s.mp4`.

```bash
node promo/capture.js
```

```bash
python3 promo/music.py
```

```bash
node promo/render.js full
```

```bash
node promo/render.js full vert
```

The vertical version opens the same `index.html` with `?vert`; only the CSS layout changes. Key content stays inside y 140–1540 and x 60–940 so it isn't covered by the Shorts/Reels interface.

```bash
ffmpeg -y -i assets/promo-20s.mp4 -vf "fps=10,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" assets/promo-preview.gif
```

Requires Playwright (Chromium) and ffmpeg. `qr.svg` points to https://onlymarch.net/app/duty/. The video has a stereo AAC soundtrack; the GIF preview is silent.

## Guide videos (English, Korean)

`assets/guide-en-30s.mp4` and `assets/guide-ko-30s.mp4` — 1920×1080, 30 fps, about 33–35 s (32.4 s timeline; the end card is held longer so the last line fits; file names keep `-30s` so links stay stable), with ElevenLabs voice narration and a soft background music bed (ElevenLabs Music `eleven_music_v2_5`, instrumental, `narration/bgm.mp3`) mixed about 8–9 dB below the voice while someone speaks (light ducking) and a little louder in pauses. They walk through the three tabs of the v1.30 screen — Month & rules, Staff, Schedule — (including the optional *staff per day & levels* panel, the person sheet and the fixed Generate button) on real app screens with an animated cursor, highlight boxes, camera zoom and captions.

- `guide-capture.js` — puts the app into each step's state in English and Korean and saves 1920×1080 screenshots plus the on-screen position of every button the cursor points at (`guide/<lang>/manifest.json`).
- `guide.html` — one scene file for both languages (`?lang=en|ko`); captions, cursor path, highlights and camera are a single timeline, and every position is computed from the manifest, so re-capturing keeps everything aligned.
- `guide-render.js` — renders 972 frames per language (length = `D` in `guide.html`) (silent).
- `narration/<lang>-<key>.mp3` — one ElevenLabs clip per caption (model `eleven_v4`; English voice "Andrew – Clear & Trustworthy", Korean voice "Hani"). Script and timing: `guide-narration.md`.
- `narrate.py` — trims each clip, places it at its caption's start time (pushed later if the previous line is still playing, sped up by at most 1.25× if it would run into the next caption), normalises to −16 LUFS and muxes the track into the video. The silent render is kept as `narration/silent-<lang>.mp4`, so it can be run again safely.

```bash
node promo/guide-capture.js
```

```bash
node promo/guide-render.js full en
```

```bash
node promo/guide-render.js full ko
```

```bash
python3 promo/narrate.py en
```

```bash
python3 promo/narrate.py ko
```

## Member guide video (Korean, vertical)

`assets/member-guide-ko.mp4` — 1080×1920, 30 fps, about 87 s, for team members on a phone: open the invite link and log in, consent, join by searching the group name (name part → pick → chief approval; the invite link joins at once), the big request button, the lock before the per-level start date, 🌙 day-off and ⭐ on-call requests, weekly weekdays, long-press counts, memo and submit, then the published schedule. Narration: ElevenLabs `eleven_v4`, voice "Hani" (`Ldr6pbPAWs2LIP4OPHYn`), one clip per scene in `narration/member/ko-<key>.mp3`; background music is `narration/bgm.mp3` played twice with a 3 s crossfade and ducked under the voice.

- `member-capture.js` — starts the team server with a temporary database and `DEV_LOGIN=1`, prepares a chief and three other members, then captures a 390×780 phone (2×) as the member: `member/ko/<key>.png` plus target boxes in `manifest.json`. The dev login row, toasts and the first-visit banner are hidden in the shots.
- `member-narrate.py plan` — trims each clip and writes the scene timeline (`member/timing.json`): each scene lasts its line plus a little room for the taps.
- `member.html` + `member-render.js` — phone frame, captions at the top, step dots, tap marks and highlight rings; renders the silent video.
- `member-narrate.py mix` — mixes voice (−16 LUFS) and music into the video (the silent render is kept as `narration/member/silent.mp4`).

```bash
node promo/member-capture.js
```

```bash
python3 promo/member-narrate.py plan
```

```bash
node promo/member-render.js full
```

```bash
python3 promo/member-narrate.py mix
```
