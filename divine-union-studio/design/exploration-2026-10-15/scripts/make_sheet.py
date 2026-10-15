"""Comparison sheet, phone-sized: 1080 px wide, A on the left, B on the right, four style frames each.

  python -I make_sheet.py <frames_dir> <out.png>

Column heads use each direction's own serif and sans; the sheet's own chrome uses Segoe UI (a neutral system
face that belongs to neither direction).
"""
import sys, pathlib
from PIL import Image, ImageDraw, ImageFont

frames, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
T = pathlib.Path(__file__).resolve().parent.parent / 'templates'

def vf(path, size, wght=None, axes=None):
    f = ImageFont.truetype(str(path), size)
    if wght is not None or axes:
        try:
            names = [a['name'] if isinstance(a['name'], str) else a['name'].decode() for a in f.get_variation_axes()]
            vals = []
            for a, n in zip(f.get_variation_axes(), names):
                v = a['default']
                if n.lower().startswith('weight') and wght is not None: v = wght
                if axes and n in axes: v = axes[n]
                vals.append(v)
            f.set_variation_by_axes(vals)
        except Exception as e:
            print('variation failed', path, e)
    return f

UI = 'C:/Windows/Fonts/segoeui.ttf'
UIB = 'C:/Windows/Fonts/seguisb.ttf'
A_SERIF = T / 'A-ministry/fonts/Newsreader-VF.ttf'
A_SANS = T / 'A-ministry/fonts/SchibstedGrotesk-VF.ttf'
B_SERIF = T / 'B-retreat/fonts/Spectral-Light.ttf'
B_SANS = T / 'B-retreat/fonts/Commissioner-VF.ttf'

W, M, GAP, FW = 1080, 28, 24, 500
FH = round(FW * 1920 / 1080)
BG, FG, MUTED, LINE = (27, 25, 23), (236, 230, 220), (160, 151, 140), (58, 54, 50)

rows = [('1', 'Hook card', '1_hook'), ('2', 'Caption + lower third', '2_caption-lower-third'),
        ('3', 'Signature move', None), ('4', 'End card', '4_end-card')]
sig = {'A': '3_signature-halo', 'B': '3_signature-counter'}
cols = {
    'A': dict(x=M, title='A · The Ministry', serif=vf(A_SERIF, 54, 300, {'Optical size': 72}), sans=vf(A_SANS, 25, 500),
              note='Newsreader + Schibsted Grotesk', chips=['#F4EDE1', '#1E1A16', '#B08D57'],
              sig='Signature: halo line drawn around the head'),
    'B': dict(x=M + FW + GAP, title='B · The Retreat', serif=vf(B_SERIF, 54), sans=vf(B_SANS, 25, 450, {'Flare': 100}),
              note='Spectral + Commissioner', chips=['#DDD5C8', '#EEEAE3', '#2A2622', '#5B3A4C'],
              sig='Signature: counter settling on 11,111'),
}
head_h = 372
H = head_h + len(rows) * (52 + FH + 40) + 30
sheet = Image.new('RGB', (W, H), BG)
d = ImageDraw.Draw(sheet)
d.text((M, 34), 'The Most Divine Union', font=ImageFont.truetype(UIB, 44), fill=FG)
d.text((M, 92), 'Two overlay directions · style frames at 1080×1920 over a stand-in interior',
       font=ImageFont.truetype(UI, 26), fill=MUTED)
d.line([(M, 150), (W - M, 150)], fill=LINE, width=2)
for k, c in cols.items():
    x = c['x']
    d.text((x, 172), c['title'], font=c['serif'], fill=FG)
    d.text((x, 246), c['note'], font=c['sans'], fill=MUTED)
    cx = x
    for hexc in c['chips']:                       # one swatch per colour, its hex underneath
        rgb = tuple(int(hexc[i:i + 2], 16) for i in (1, 3, 5))
        d.rectangle([cx, 284, cx + 104, 314], fill=rgb, outline=LINE)
        d.text((cx, 318), hexc, font=ImageFont.truetype(UI, 19), fill=MUTED)
        cx += 120
y = head_h
for num, label, stem in rows:
    for k, c in cols.items():
        x = c['x']
        name = stem or sig[k]
        lab = f'{k}{num} · {label}' if stem else f'{k}{num} · {c["sig"].split(": ")[1].capitalize()}'
        d.text((x, y + 8), lab, font=c['sans'], fill=FG)
        im = Image.open(frames / f'{k}_{name}.png').convert('RGB').resize((FW, FH), Image.LANCZOS)
        sheet.paste(im, (x, y + 52))
        d.rectangle([x - 1, y + 51, x + FW, y + 52 + FH], outline=LINE)
    y += 52 + FH + 40
d.text((M, H - 46), 'Everything that reads sits inside x 120–888, y 288–1248. Fonts are OFL, from github.com/google/fonts.',
       font=ImageFont.truetype(UI, 20), fill=MUTED)
sheet.save(out, optimize=True)
print(out, sheet.size)
