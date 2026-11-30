#!/usr/bin/env python3
"""가이드 영상에 ElevenLabs 내레이션을 합칩니다.

사용: python3 promo/narrate.py en|ko
  입력: promo/narration/<lang>-<키>.mp3   (문장별 음성, ElevenLabs eleven_v4)
        assets/guide-<lang>-30s.mp4       (node promo/guide-render.js full <lang> 결과, 무음)
  출력: assets/guide-<lang>-30s.mp4 에 음성 트랙을 넣어 덮어씀 (원본 무음 영상은 promo/narration/silent-<lang>.mp4 로 보관)

배치 규칙
  - 각 문장은 앞뒤 무음을 잘라 낸 뒤, 자막 구간 시작 시각(SLOTS)에 맞춰 놓습니다.
  - 앞 문장이 길어 겹치면 앞 문장이 끝난 뒤 GAP초 뒤로 밉니다.
  - 다음 구간 시작 + SPILL초 안에 끝나지 않으면 atempo로 최대 MAX_TEMPO배까지 빠르게 합니다.
  - 마지막 문장이 30초를 넘으면 마지막 화면(끝 카드)을 그만큼 더 보여 줍니다(마지막 프레임 정지, tpad).
"""
import json, os, subprocess, sys, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, 'promo', 'narration')
LANG = sys.argv[1] if len(sys.argv) > 1 else 'en'
SR, GAP, SPILL, MAX_TEMPO, DUR = 48000, 0.12, 0.45, 1.25, 32.4
MUSIC_LUFS = -23            # 배경음악 크기(LUFS, 덕킹 전). 음성은 −16 → 말할 때 음악은 음성보다 약 8~9 dB 작음

# 키, 자막 구간 시작(초) — promo/guide.html 의 CAPS 시간표와 같음 (00: 제목 화면, zz: 마지막 화면)
SLOTS = [('00', 0.4), ('1a', 2.7), ('1b', 5.0), ('1c', 7.6), ('2a', 10.0), ('2b', 11.4), ('2c', 14.2), ('3a', 17.0),
         ('3b', 18.8), ('4a', 21.0), ('4b', 22.4), ('4c', 24.4), ('4d', 26.0), ('5a', 27.6), ('5b', 29.0), ('zz', 31.0)]

def run(args):
    return subprocess.run(args, check=True, capture_output=True, text=True)

def trimmed(src, dst, tempo=1.0):
    """앞뒤 무음 제거(+선택적 속도 조절) → 48 kHz 모노 WAV. 길이(초) 반환"""
    af = ('silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,'
          'areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse')
    if tempo > 1.0001: af += f',atempo={tempo:.4f}'
    run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-af', af, '-ar', str(SR), '-ac', '1', dst])
    return float(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst]).stdout)

tmp = os.path.join(D, 'tmp'); os.makedirs(tmp, exist_ok=True)
plan, prev_end = [], 0.0
for i, (k, slot) in enumerate(SLOTS):
    src = os.path.join(D, f'{LANG}-{k}.mp3'); wav = os.path.join(tmp, f'{LANG}-{k}.wav')
    L = trimmed(src, wav)
    start = max(slot, prev_end + GAP)
    limit = SLOTS[i + 1][1] + SPILL if i + 1 < len(SLOTS) else start + 99   # 마지막 문장은 속도를 바꾸지 않음(끝 카드를 늘림)
    tempo = 1.0
    if start + L > limit:
        tempo = min(MAX_TEMPO, L / max(0.3, limit - start))
        L = trimmed(src, wav, tempo)
    plan.append({'key': k, 'slot': slot, 'start': round(start, 3), 'len': round(L, 3), 'tempo': round(tempo, 3)})
    prev_end = start + L

# 끝 카드 연장: 마지막 문장 뒤 0.6초 여유
OUT = max(DUR, round(prev_end + 0.6, 1)); EXT = round(OUT - DUR, 2)

# 한 트랙으로 합치기: 각 문장을 adelay로 제 위치에 놓고 amix(normalize=0)로 겹침 없이 더함
inputs, filt = [], []
for j, p in enumerate(plan):
    inputs += ['-i', os.path.join(tmp, f"{LANG}-{p['key']}.wav")]
    ms = int(p['start'] * 1000); filt.append(f'[{j}]adelay={ms}|{ms}[a{j}]')
filt.append(''.join(f'[a{j}]' for j in range(len(plan))) + f'amix=inputs={len(plan)}:normalize=0,apad,atrim=0:{OUT},'
            'loudnorm=I=-16:TP=-1.5:LRA=11[out]')
mix = os.path.join(D, f'mix-{LANG}.wav')
run(['ffmpeg', '-y', '-v', 'error', *inputs, '-filter_complex', ';'.join(filt), '-map', '[out]', '-ar', str(SR), '-ac', '2', mix])

# 배경음악(선택): promo/narration/bgm.mp3 가 있으면 음성 아래에 잔잔하게 깔기
#   음악은 MUSIC_LUFS(덕킹 후 음성보다 약 8~9 dB 낮게)로 맞추고, 말할 때는 사이드체인으로 몇 dB 더 낮춤(ducking).
#   0.6초 페이드인, 끝 2초 페이드아웃, 영상 길이(OUT)에 맞춰 자름. 합친 뒤 리미터로 피크 −1.5 dBTP.
bgm = os.path.join(D, 'bgm.mp3')
if os.path.exists(bgm):
    voice = os.path.join(tmp, 'voice.wav'); shutil.move(mix, voice)
    fo = max(0.0, OUT - 2.0)
    run(['ffmpeg', '-y', '-v', 'error', '-i', voice, '-i', bgm, '-filter_complex',
         f'[1:a]aresample={SR},aformat=channel_layouts=stereo,atrim=0:{OUT},apad,atrim=0:{OUT},loudnorm=I={MUSIC_LUFS}:TP=-6:LRA=7,'
         f'afade=t=in:d=0.6,afade=t=out:st={fo}:d=2[m];'
         '[0:a]asplit=2[v][sc];[m][sc]sidechaincompress=threshold=0.06:ratio=2:attack=60:release=500:makeup=1[md];'
         '[v][md]amix=inputs=2:normalize=0,alimiter=limit=0.84:level=false[out]',
         '-map', '[out]', '-ar', str(SR), '-ac', '2', mix])

# 영상에 합치기 (무음 원본은 따로 보관해 다시 실행해도 음성이 두 번 들어가지 않게 함)
vid = os.path.join(ROOT, 'assets', f'guide-{LANG}-30s.mp4'); silent = os.path.join(D, f'silent-{LANG}.mp4')
has_audio = run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', vid]).stdout.strip()
if not has_audio: shutil.copyfile(vid, silent)
vopt = ['-c:v', 'copy'] if EXT <= 0 else ['-vf', f'tpad=stop_mode=clone:stop_duration={EXT}', '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p']
run(['ffmpeg', '-y', '-v', 'error', '-i', silent, '-i', mix, '-map', '0:v', '-map', '1:a', *vopt,
     '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', vid])
shutil.rmtree(tmp, ignore_errors=True)
json.dump(plan, open(os.path.join(D, f'plan-{LANG}.json'), 'w'), indent=1)
for p in plan: print(f"{p['key']:>3}  slot {p['slot']:5.2f}  start {p['start']:6.2f}  len {p['len']:5.2f}  tempo {p['tempo']}")
print('done', vid, f'{OUT}s' + (f' (끝 카드 +{EXT}s)' if EXT > 0 else ''))
