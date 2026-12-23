#!/usr/bin/env python3
"""이모지 → 선 아이콘 글꼴(DutyIcons) 만들기.

화면의 이모지 글자(📅 👥 ⚙️ …)는 그대로 두고, 그 글자만 아이콘으로 그리는 작은 글꼴을 만들어
index.html 에 넣습니다(@font-face, unicode-range). 글자는 바뀌지 않으므로 번역·검색·복사·시험에 영향이 없고,
글꼴을 못 쓰는 곳(기본 도구 설명 등)에서는 예전처럼 이모지가 보입니다.
주의: 글자 뒤에 이모지 표시 선택자(U+FE0F)를 붙이면 브라우저가 색 이모지를 먼저 고르므로, 소스에는 ⚠ ⚙ ⚖ ℹ 처럼 선택자 없이 씁니다.

아이콘: Phosphor Icons (MIT License, © Phosphor Icons) regular 세트.
실행:  npm i @phosphor-icons/core && pip install fonttools brotli
       python3 tools/build-icon-font.py <node_modules/@phosphor-icons/core/assets/regular> [index.html]
"""
import base64, io, re, sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path

ICONS = {  # 글자 → Phosphor 아이콘 이름
    0x1F4C5: 'calendar-blank', 0x26A0: 'warning', 0x1F465: 'users', 0x2B50: 'star', 0x1F5A8: 'printer',
    0x270E: 'pencil-simple', 0x1F319: 'moon', 0x1F4F1: 'qr-code', 0x1F4DD: 'note-pencil', 0x1F517: 'link',
    0x1F3C6: 'trophy', 0x1F4D2: 'notebook', 0x1F512: 'lock', 0x1F4E2: 'megaphone', 0x1FA7A: 'stethoscope',
    0x1F4E9: 'envelope-simple', 0x2699: 'gear', 0x2696: 'scales', 0x1F4CA: 'chart-bar', 0x1F6E0: 'wrench',
    0x1F50D: 'magnifying-glass', 0x1F310: 'globe', 0x2139: 'info', 0x26D4: 'prohibit', 0x1F4A1: 'lightbulb',
    0x1F44D: 'thumbs-up', 0x1F4AC: 'chat-circle', 0x1F449: 'hand-pointing', 0x1F3E5: 'hospital',
}
UPM, BOX, SCALE = 1000, 256, 4.3          # 아이콘 256칸 → 약 1.1em
ADV, DESC = 1150, -190                     # 글자 폭 · 아이콘 아래쪽 위치(글줄 가운데에 오도록)

def build(src, fam='DutyIcons'):
    glyphs, cmap, metrics = {'.notdef': None}, {}, {'.notdef': (500, 0)}
    order = ['.notdef']
    for cp, name in ICONS.items():
        svg = open(f'{src}/{name}' + ('' if fam == 'regular' else '-' + fam) + '.svg', encoding='utf-8').read()
        gname = 'u%04X' % cp
        pen = T2CharStringPen(ADV, None)
        side = (ADV - BOX * SCALE) / 2
        tp = TransformPen(pen, (SCALE, 0, 0, -SCALE, side, BOX * SCALE + DESC))   # y축 뒤집기
        for d in re.findall(r'<path[^>]*\sd="([^"]+)"', svg): parse_path(d, tp)
        glyphs[gname] = pen.getCharString(); cmap[cp] = gname; metrics[gname] = (ADV, int(side)); order.append(gname)
    e = T2CharStringPen(500, None); glyphs['.notdef'] = e.getCharString()
    fb = FontBuilder(UPM, isTTF=False)
    fb.setupGlyphOrder(order); fb.setupCharacterMap(cmap)
    fb.setupCFF('DutyIcons', {'FullName': 'DutyIcons'}, glyphs, {})
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=880, descent=-200)
    fb.setupNameTable({'familyName': 'DutyIcons', 'styleName': 'Regular', 'licenseDescription': 'Icons: Phosphor Icons, MIT License'})
    fb.setupOS2(sTypoAscender=880, sTypoDescender=-200, usWinAscent=880, usWinDescent=200)
    fb.setupPost()
    fb.font.flavor = 'woff2'
    buf = io.BytesIO(); fb.save(buf); return buf.getvalue()

if __name__ == '__main__':
    # 보통 글씨에는 regular, 굵은 글씨(제목·주 버튼)에는 bold 아이콘
    rng = ','.join('U+%X' % c for c in sorted(ICONS)); css = ''
    for w, sub in (('100 500', 'regular'), ('600 900', 'bold')):
        data = build(sys.argv[1].rstrip('/').rsplit('/', 1)[0] + '/' + sub, sub)
        css += ("@font-face{font-family:DutyIcons;font-weight:" + w + ";font-display:block;"
                f"src:url(data:font/woff2;base64,{base64.b64encode(data).decode()}) format('woff2');unicode-range:{rng}}}\n")
        print(sub, len(data), 'bytes woff2', file=sys.stderr)
    css = css.rstrip()
    if len(sys.argv) > 2:
        p = sys.argv[2]; s = open(p, encoding='utf-8').read()
        a, b = '/* DutyIcons:begin */', '/* DutyIcons:end */'
        i, j = s.index(a), s.index(b)
        open(p, 'w', encoding='utf-8').write(s[:i + len(a)] + '\n' + css + '\n' + s[j:])
    else: print(css)
