#!/usr/bin/env python3
"""구성원용 사용법 영상(세로): 문장별 음성 길이로 장면 시간표를 만들고, 렌더 뒤 음성·배경음악을 합칩니다.

사용
  python3 promo/member-narrate.py plan   → promo/member/timing.json (장면 시작·길이·음성 시작)
  node promo/member-render.js full       → assets/member-guide-ko.mp4 (무음)
  python3 promo/member-narrate.py mix    → 같은 파일에 음성(−16 LUFS)+배경음악(덕킹) 합침. 무음본은 promo/narration/member/silent.mp4
입력: promo/narration/member/ko-<키>.mp3 (ElevenLabs eleven_v4, 목소리 Hani), promo/narration/bgm.mp3
"""
import json, os, subprocess, sys, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, 'promo', 'narration', 'member'); TMP = os.path.join(D, 'tmp'); os.makedirs(TMP, exist_ok=True)
TIMING = os.path.join(ROOT, 'promo', 'member', 'timing.json')
VIDEO = os.path.join(ROOT, 'assets', 'member-guide-ko.mp4')
KEYS = ['00', 'login', 'consent', 'find', 'findq', 'joinname', 'home', 'lock', 'off', 'want', 'dow', 'tip', 'memo', 'done', 'mine', 'sched', 'zz']
LEAD, TAIL, MIN = 0.45, 0.6, 2.6   # 장면 시작 뒤 말 시작, 말 끝난 뒤 여유, 장면 최소 길이(초)
EXTRA = {'findq': 0.6, 'off': 0.8, 'want': 0.5, 'dow': 0.4, 'sched': 0.9, 'zz': 1.4}   # 탭 동작·화면 전환에 더 필요한 시간
SR = 48000

def run(a): return subprocess.run(a, check=True, capture_output=True, text=True)
def dur(f): return float(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout)

def plan():
    t, out = 0.2, {}
    for k in KEYS:
        wav = os.path.join(TMP, k + '.wav')
        run(['ffmpeg', '-y', '-v', 'error', '-i', os.path.join(D, f'ko-{k}.mp3'), '-af',
             'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,'
             'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse', '-ar', str(SR), '-ac', '1', wav])
        L = dur(wav); d = round(max(MIN, LEAD + L + TAIL + EXTRA.get(k, 0)), 2)
        out[k] = {'start': round(t, 2), 'dur': d, 'voice': round(t + LEAD, 2), 'len': round(L, 2)}
        t += d
    total = round(t + 0.3, 2)
    json.dump({'total': total, 'scenes': out}, open(TIMING, 'w'), indent=1)
    print('total', total, {k: v['dur'] for k, v in out.items()})

def mix():
    T = json.load(open(TIMING)); OUT = T['total']
    silent = os.path.join(D, 'silent.mp4')
    if not os.path.exists(silent) or os.path.getmtime(VIDEO) > os.path.getmtime(silent) + 5: shutil.copy(VIDEO, silent)
    ins, filt = [], []
    for j, k in enumerate(KEYS):
        ins += ['-i', os.path.join(TMP, k + '.wav')]; ms = int(T['scenes'][k]['voice'] * 1000)
        filt.append(f'[{j}]adelay={ms}|{ms}[a{j}]')
    filt.append(''.join(f'[a{j}]' for j in range(len(KEYS))) + f'amix=inputs={len(KEYS)}:normalize=0,apad,atrim=0:{OUT},loudnorm=I=-16:TP=-1.5:LRA=11[out]')
    voice = os.path.join(TMP, 'voice.wav')
    run(['ffmpeg', '-y', '-v', 'error', *ins, '-filter_complex', ';'.join(filt), '-map', '[out]', '-ar', str(SR), '-ac', '2', voice])
    # 배경음악: 37초 곡을 두 번 이어(3초 교차) 영상 길이에 맞추고, 말할 때 낮춤
    bgm = os.path.join(ROOT, 'promo', 'narration', 'bgm.mp3'); fo = max(0, OUT - 2.5)
    mixf = os.path.join(TMP, 'mix.wav')
    run(['ffmpeg', '-y', '-v', 'error', '-i', voice, '-i', bgm, '-i', bgm, '-filter_complex',
         f'[1:a][2:a]acrossfade=d=3[bb];[bb]aresample={SR},aformat=channel_layouts=stereo,atrim=0:{OUT},apad,atrim=0:{OUT},'
         f'loudnorm=I=-23:TP=-6:LRA=7,afade=t=in:d=0.6,afade=t=out:st={fo}:d=2.5[m];'
         '[0:a]asplit=2[v][sc];[m][sc]sidechaincompress=threshold=0.06:ratio=2:attack=60:release=500:makeup=1[md];'
         '[v][md]amix=inputs=2:normalize=0,alimiter=limit=0.84:level=false[out]', '-map', '[out]', '-ar', str(SR), '-ac', '2', mixf])
    run(['ffmpeg', '-y', '-v', 'error', '-i', silent, '-i', mixf, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
         '-shortest', '-movflags', '+faststart', VIDEO])
    print('mixed', VIDEO, dur(VIDEO))

{'plan': plan, 'mix': mix}[sys.argv[1] if len(sys.argv) > 1 else 'plan']()
