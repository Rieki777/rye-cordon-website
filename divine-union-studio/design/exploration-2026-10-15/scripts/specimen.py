"""Type specimen for choosing the two directions' fonts. Writes an HTML page per group; screenshot with headless shell."""
import os, sys, pathlib
root = pathlib.Path(sys.argv[1]); out = pathlib.Path(sys.argv[2]); group = sys.argv[3]
C = root / 'fonts' / '_candidates'
def u(p): return (C / p).resolve().as_uri()
faces = {
 'Newsreader': [('newsreader/Newsreader[opsz,wght].ttf','normal','200 800'),('newsreader/Newsreader-Italic[opsz,wght].ttf','italic','200 800')],
 'Literata': [('literata/Literata[opsz,wght].ttf','normal','200 900'),('literata/Literata-Italic[opsz,wght].ttf','italic','200 900')],
 'Spectral': [('spectral/Spectral-Light.ttf','normal','300'),('spectral/Spectral-LightItalic.ttf','italic','300'),('spectral/Spectral-Regular.ttf','normal','400'),('spectral/Spectral-Italic.ttf','italic','400'),('spectral/Spectral-Medium.ttf','normal','500'),('spectral/Spectral-MediumItalic.ttf','italic','500')],
 'Alegreya': [('alegreya/Alegreya[wght].ttf','normal','400 900'),('alegreya/Alegreya-Italic[wght].ttf','italic','400 900')],
 'LibreCaslonText': [('librecaslontext/LibreCaslonText[wght].ttf','normal','400 700'),('librecaslontext/LibreCaslonText-Italic[wght].ttf','italic','400 700')],
 'Brygada': [('brygada1918/Brygada1918[wght].ttf','normal','400 700'),('brygada1918/Brygada1918-Italic[wght].ttf','italic','400 700')],
 'SortsMillGoudy': [('sortsmillgoudy/SortsMillGoudy-Regular.ttf','normal','400'),('sortsmillgoudy/SortsMillGoudy-Italic.ttf','italic','400')],
 'Vollkorn': [('vollkorn/Vollkorn[wght].ttf','normal','400 900'),('vollkorn/Vollkorn-Italic[wght].ttf','italic','400 900')],
 'Schibsted': [('schibstedgrotesk/SchibstedGrotesk[wght].ttf','normal','400 900')],
 'HostGrotesk': [('hostgrotesk/HostGrotesk[wght].ttf','normal','300 800')],
 'Hanken': [('hankengrotesk/HankenGrotesk[wght].ttf','normal','100 900')],
 'Commissioner': [('commissioner/Commissioner[FLAR,VOLM,slnt,wght].ttf','normal','100 900')],
 'YsabeauOffice': [('ysabeauoffice/YsabeauOffice[wght].ttf','normal','1 1000')],
 'AlegreyaSans': [('alegreyasans/AlegreyaSans-Regular.ttf','normal','400'),('alegreyasans/AlegreyaSans-Medium.ttf','normal','500'),('alegreyasans/AlegreyaSans-Light.ttf','normal','300')],
}
css = []
for fam, lst in faces.items():
    for p, st, w in lst:
        css.append(f'@font-face{{font-family:"{fam}";src:url("{u(p)}");font-style:{st};font-weight:{w};}}')
groups = {
 'A': [('Newsreader',300,'Schibsted',400,''),('Newsreader',300,'HostGrotesk',400,''),('Newsreader',300,'Hanken',400,''),('Literata',300,'Schibsted',400,'')],
 'B': [('Spectral',300,'Commissioner',400,'"FLAR" 100'),('Alegreya',400,'AlegreyaSans',400,''),('LibreCaslonText',400,'YsabeauOffice',400,''),('Brygada',400,'Commissioner',400,'"FLAR" 100')],
 'B2': [('SortsMillGoudy',400,'AlegreyaSans',400,''),('Vollkorn',400,'Commissioner',400,'"FLAR" 60'),('Literata',300,'AlegreyaSans',400,''),('Spectral',300,'AlegreyaSans',400,'')],
}
cells = []
for serif, sw, sans, nw, fvs in groups[group]:
    cells.append(f'''
<div class="cell">
  <div class="dark">
    <div class="kick" style="font-family:{sans};font-weight:{nw};font-variation-settings:{fvs or 'normal'}">THE MOST DIVINE UNION</div>
    <div class="hook" style="font-family:{serif};font-weight:{sw}">Your aura has been <i>assessed.</i></div>
    <div class="cap" style="font-family:{serif};font-weight:{max(sw,400)}">There is a tax on your <i>aura.</i></div>
    <div class="lt" style="font-family:{serif};font-weight:{max(sw,400)}">Divine Father</div>
    <div class="sc" style="font-family:{serif};font-weight:{max(sw,400)}">11,111 lifetimes together</div>
    <div class="sm" style="font-family:{sans};font-weight:{nw};font-variation-settings:{fvs or 'normal'}">11,111 lifetimes together · a comedy ministry</div>
  </div>
  <div class="light">
    <div class="end" style="font-family:{serif};font-weight:{sw}">Book a Field Adjacency <i>Session</i></div>
    <div class="num" style="font-family:{serif};font-weight:{sw}">11,111</div>
    <div class="tell" style="font-family:{sans};font-weight:{nw};font-variation-settings:{fvs or 'normal'}">a comedy ministry</div>
    <div class="label">{serif} {sw} + {sans} {nw} {fvs}</div>
  </div>
</div>''')
html = f'''<!doctype html><html><head><meta charset="utf-8"><style>
{chr(10).join(css)}
body{{margin:0;background:#888;width:1600px;}}
.grid{{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px}}
.dark{{background:#4a3a2c;color:#f3ecdf;padding:28px 36px}}
.light{{background:#f1eadc;color:#221d18;padding:24px 36px}}
.kick{{font-size:20px;letter-spacing:.16em}}
.hook{{font-size:84px;line-height:1.02;margin:10px 0 18px;letter-spacing:-.01em}}
.cap{{font-size:46px;margin-bottom:16px}}
.lt{{font-size:44px}}
.sc{{font-size:30px;font-variant-caps:all-small-caps;letter-spacing:.1em;margin-bottom:12px}}
.sm{{font-size:22px;letter-spacing:.06em;opacity:.9}}
.end{{font-size:56px;line-height:1.05}}
.num{{font-size:96px;font-variant-numeric:tabular-nums lining-nums}}
.tell{{font-size:24px;letter-spacing:.04em}}
.label{{font:14px monospace;color:#7a6a5a;margin-top:8px}}
</style></head><body><div class="grid">{''.join(cells)}</div></body></html>'''
out.write_text(html, encoding='utf-8')
print(out)
