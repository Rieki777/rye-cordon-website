"""Stand-in footage plate: a warm, softly lit, out-of-focus interior with one seated speaker.

Lighting idea: a cream pool of light on the wall behind the speaker's head (cream at the centre) that falls
off to umber at the frame edges (cream-to-umber vignette), the way a lit subject in a dim, dressed room
reads in a MasterClass-style interview. The text zones (top of the safe box for titles, the lower band for
lower thirds and captions) end up mid-dark, as they would on well-shot footage.

Draws a 2x plate (2160x3840) with numpy, writes plate_2x.png and plate_1x.png.
The speaker's head is centred at x=540, y=760 (1x), which is where the templates' halo default sits.

Usage: python -I make_plate.py <out_dir>
"""
import sys, pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
S = 2
W, H = 1080 * S, 1920 * S
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

def rgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255.0

def _box(a, r, axis):
    n = a.shape[axis]
    pad = [(0, 0)] * a.ndim; pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode='edge'), axis=axis, dtype=np.float64)
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, np.arange(0, n), axis=axis)
    return ((hi - lo) / (2 * r + 1)).astype(np.float32)

def blur(arr, sigma):
    """Gaussian blur approximated by three box passes per axis (float precision, no banding)."""
    r = max(1, int(round(np.sqrt(12 * sigma * sigma / 3 + 1) / 2)))
    o = arr.astype(np.float32)
    for _ in range(3):
        o = _box(_box(o, r, 0), r, 1)
    return o

def falloff(cx, cy, rx, ry, p=2.0):
    """1 at the centre, smooth to 0 at distance 1 (ellipse units)."""
    d = np.sqrt(((xx - cx * S) / (rx * S)) ** 2 + ((yy - cy * S) / (ry * S)) ** 2)
    return np.clip(1 - d, 0, 1) ** p

def poly(points, feather):
    im = Image.new('L', (W, H), 0)
    ImageDraw.Draw(im).polygon([(x * S, y * S) for x, y in points], fill=255)
    m = np.asarray(im, np.float32) / 255.0
    return blur(m, feather * S) if feather else m

def ellipse(box, feather):
    im = Image.new('L', (W, H), 0)
    ImageDraw.Draw(im).ellipse([v * S for v in box], fill=255)
    m = np.asarray(im, np.float32) / 255.0
    return blur(m, feather * S) if feather else m

def mix(base, color, m):
    return base * (1 - m[..., None]) + color * m[..., None]

# 1. Dim warm wall, slightly darker at the top.
img = np.broadcast_to(rgb('#54423A'), (H, W, 3)).copy()
img = mix(img, rgb('#3F3129'), np.clip(1 - yy / (0.5 * H), 0, 1) * 0.6)

# 2. The cream pool of light behind the speaker (the "cream" of the cream-to-umber vignette).
img = mix(img, rgb('#D8C4A6'), 0.80 * falloff(400, 640, 640, 700, 1.5))     # window wash, from upper left
img = mix(img, rgb('#E9DCC6'), 0.35 * falloff(250, 470, 380, 420, 1.8))

# 3. Out-of-focus room: umber cabinet edge (right), warm lamp (upper right, outside the text column),
#    dried grasses and a clay vessel (left, low contrast).
img = mix(img, rgb('#33261F'), 0.85 * poly([(918, 0), (1080, 0), (1080, 1920), (940, 1920), (925, 900)], 22))
img = mix(img, rgb('#F2D6A6'), 0.95 * ellipse((905, 360, 1035, 470), 18))
img = mix(img, rgb('#C59A63'), 0.30 * falloff(970, 420, 260, 220, 2.2))
grass = np.zeros((H, W), np.float32)
for x0, top in [(60, 620), (120, 560), (175, 690), (35, 760)]:
    grass = np.maximum(grass, ellipse((x0 - 34, top, x0 + 46, top + 480), 20))
img = mix(img, rgb('#8D7458'), 0.55 * grass)
img = mix(img, rgb('#3B2D24'), 0.75 * poly([(40, 1170), (215, 1170), (235, 1480), (25, 1480)], 20))

# 4. The speaker: dark linen-taupe shirt with rounded shoulders, open collar, neck, head, dark hair.
#    HEAD_Y is the head centre; a medium close-up with the eyes a little above the frame's centre.
HEAD_Y = 760
dy = HEAD_Y - 700
sh = [(150, 1920), (160, 1250 + dy), (190, 1150 + dy), (250, 1095 + dy), (350, 1040 + dy), (455, 990 + dy), (540, 975 + dy),
      (625, 990 + dy), (730, 1040 + dy), (830, 1095 + dy), (890, 1150 + dy), (920, 1250 + dy), (930, 1920)]   # neck base, shoulders, arms
body = poly(sh, 26)
img = mix(img, rgb('#6A5545'), body)
img = mix(img, rgb('#6E5A4A'), 0.6 * body * falloff(430, 1150 + dy, 260, 300, 1.5))    # key-side sheen on the shirt
img = mix(img, rgb('#9A705A'), 0.8 * poly([(488, 975 + dy), (592, 975 + dy), (560, 1105 + dy), (520, 1105 + dy)], 16))   # collar opening
img = mix(img, rgb('#8E6650'), poly([(480, 820 + dy), (600, 820 + dy), (610, 990 + dy), (470, 990 + dy)], 16))      # neck
head = ellipse((540 - 124, HEAD_Y - 158, 540 + 124, HEAD_Y + 158), 16)
img = mix(img, rgb('#A97C62'), head)
img = mix(img, rgb('#D1A585'), 0.45 * head * falloff(480, HEAD_Y - 20, 150, 190, 1.4))     # window key on the face
hair = ellipse((540 - 134, HEAD_Y - 176, 540 + 134, HEAD_Y + 34), 18) * np.clip(((HEAD_Y + 40) * S - yy) / (160 * S), 0, 1)
img = mix(img, rgb('#2E221B'), 0.93 * hair)

# 5. Lens defocus, then the umber vignette and a darker floor of frame.
img = blur(img, 10 * S)
r = np.sqrt(((xx - 0.5 * W) / (0.70 * W)) ** 2 + ((yy - 0.38 * H) / (0.60 * H)) ** 2)
img = mix(img, rgb('#271C16'), 0.75 * np.clip((r - 0.55) / 0.7, 0, 1) ** 1.4)
img = mix(img, rgb('#2A1F18'), 0.45 * np.clip((yy - 0.60 * H) / (0.40 * H), 0, 1) ** 1.2)

px = np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8)
Image.fromarray(px, 'RGB').save(out / 'plate_2x.png')
Image.fromarray(px, 'RGB').resize((1080, 1920), Image.LANCZOS).save(out / 'plate_1x.png')

# Report mean luminance in the text zones (for ivory text contrast) and around the halo.
lin = np.where(img <= 0.04045, img / 12.92, ((img + 0.055) / 1.055) ** 2.4)
lum = (0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2])   # WCAG relative luminance
def zone(x0, y0, x1, y1): return float(lum[y0 * S:y1 * S, x0 * S:x1 * S].mean())
print('contrast vs ivory F4EDE1 (L=0.84): text needs >= 4.5 -> zone L <= 0.148')
print('hook zone 120-888 x 300-560   mean L =', round(zone(120, 300, 888, 560), 3))
print('lower third 120-888 x 930-1070 mean L =', round(zone(120, 930, 888, 1070), 3))
print('caption 120-888 x 1100-1248  mean L =', round(zone(120, 1100, 888, 1248), 3))
print('halo ring band (wall at r~220) mean L =', round(zone(330, 520, 750, 560), 3))
