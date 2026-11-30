# Guide video narration (ElevenLabs)

Narration for `assets/guide-en-30s.mp4` and `assets/guide-ko-30s.mp4`.
Each caption has one short line, generated as a separate clip with ElevenLabs (`eleven_v4`) and saved as `narration/<lang>-<key>.mp3`.
`python3 promo/narrate.py <lang>` places the clips on the timeline and muxes them into the video (see `promo/README.md`).
The actual placement of each line is written to `narration/plan-<lang>.json`.
The file names keep `-30s` for stable links; since v1.25 (the *staff per day* scene, 1c) the videos run about 33 s (EN) and 35 s (KO).

- Background music: `narration/bgm.mp3`, ElevenLabs Music (`eleven_music_v2_5`, instrumental, 37 s). Prompt: *Light, calm instrumental background music for a software tutorial: soft felt piano and gentle plucked acoustic guitar over a quiet warm pad, very light brushed percussion, relaxed medium tempo around 95 BPM, positive and unobtrusive, steady low energy throughout with no big build-ups, clean modern production, ends with a soft resolved chord. No vocals.* `narrate.py` sets it to −23 LUFS before ducking (voice −16 LUFS; about 8–9 dB under the voice while speaking), fades it in/out and ducks it under the voice; delete the file to mix voice only.
- English voice: Andrew – Clear & Trustworthy (`WIi4Wzyjc860r5dZ3gjK`)
- Korean voice: Hani – warm, intelligent, trustworthy, gentle (`Ldr6pbPAWs2LIP4OPHYn`)

| Key | Caption starts (s) | English | 한국어 |
|---|---|---|---|
| 00 | 0.4 | Five steps to a fair duty roster. | 다섯 단계로 당직표를 만듭니다. |
| 1a | 2.7 | Pick the month, and mark the holidays. | 연월과 공휴일을 확인합니다. |
| 1b | 5.0 | Set rest days, and a target score. | 제외일과 목표 점수를 정합니다. |
| 1c | 7.6 | Need two on duty? Expand to set the slots. | 하루 인원은 필요할 때만 펼쳐서 정합니다. |
| 2a | 10.0 | Add your staff. | 근무자를 입력합니다. |
| 2b | 11.4 | Type preferred dates, and tap weekdays. | 희망일을 쓰고, 요일을 누릅니다. |
| 2c | 14.2 | Or pick the days on a calendar. | 달력에서 고를 수도 있습니다. |
| 3a | 17.0 | Check, then generate. | 점검 후 생성합니다. |
| 3b | 18.8 | Thousands of plans, in seconds. | 몇 초 만에 수천 개 안을 시험합니다. |
| 4a | 21.0 | Compare the top three. | 상위 세 안을 비교합니다. |
| 4b | 22.4 | Click a name to see their duties. | 이름을 누르면 근무일이 보입니다. |
| 4c | 24.4 | Swap shifts if needed. | 직접 바꿀 수도 있습니다. |
| 4d | 26.0 | Check the fairness score. | 공정성 점수를 확인합니다. |
| 5a | 27.6 | Then print, or save. | 출력하거나 저장합니다. |
| 5b | 29.0 | A one-page A4 roster. | 에이포 한 장 당직표, 완성. |
| zz | 31.0 | Try it free. | 지금 무료로 써 보세요. |
