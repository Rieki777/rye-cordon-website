"""Machine QA for an overlay render and its composite.

  python -I qa_check.py <overlay_dir> <fps> [--mp4 out.mp4 --sheet sheet.png --times 0,0.5,...]

1. Safe box: in every overlay frame, everything that is drawn (alpha > 40, i.e. ignoring the faint edge of
   the legibility shadow) must sit inside x 120-888, y 288-1248. On opaque card frames the check runs on the
   ink pixels instead (pixels that differ from the card ground).
2. Motion: per-frame change of the overlay, so overlapping moves show up as two regions changing at once.
3. MP4: duration / frames / streams, speech onsets in the delivered audio (silencedetect), and a contact
   sheet of frames pulled from the MP4 itself (not from the overlay), at the requested times.
"""
import argparse, glob, os, re, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument('overlay'); ap.add_argument('fps', type=float)
ap.add_argument('--mp4'); ap.add_argument('--sheet'); ap.add_argument('--times', default='')
a = ap.parse_args()
X0, X1, Y0, Y1 = 120, 888, 288, 1248

files = sorted(glob.glob(os.path.join(a.overlay, 'frame_*.png')))
worst = None; outside = []
prev = None; busy = []
regions = {'top 288-640': (288, 640), 'middle 640-940': (640, 940), 'lower 940-1100': (940, 1100), 'caption 1100-1248': (1100, 1249)}
for i, f in enumerate(files):
    im = np.asarray(Image.open(f).convert('RGBA')).astype(np.int16)
    al = im[..., 3]
    if al.min() > 0:                         # full-frame card (fading or opaque): find ink against the ground colour
        ground = np.median(im[..., :3].reshape(-1, 3), axis=0)
        mask = np.abs(im[..., :3] - ground).sum(-1) > 60
    else:
        mask = al > 40
    ys, xs = np.nonzero(mask)
    if len(xs):
        bb = (xs.min(), ys.min(), xs.max(), ys.max())
        if bb[0] < X0 or bb[2] > X1 or bb[1] < Y0 or bb[3] > Y1:
            outside.append((i, bb))
    if prev is not None:
        # what changed since the previous frame, as separate blobs on an 8-px grid (a ring or a card is one blob)
        diff = (np.abs(im - prev).sum(-1) > 6)
        g = diff.reshape(240, 8, 135, 8).any(axis=(1, 3))
        g = g | np.roll(g, 1, 0) | np.roll(g, -1, 0) | np.roll(g, 1, 1) | np.roll(g, -1, 1)
        g = g | np.roll(g, 2, 0) | np.roll(g, -2, 0) | np.roll(g, 2, 1) | np.roll(g, -2, 1)
        seen = np.zeros_like(g); blobs = 0
        for y0, x0 in zip(*np.nonzero(g)):
            if seen[y0, x0]: continue
            blobs += 1; stack = [(y0, x0)]; seen[y0, x0] = True
            while stack:
                yy, xx = stack.pop()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = yy + dy, xx + dx
                    if 0 <= ny < 240 and 0 <= nx < 135 and g[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True; stack.append((ny, nx))
        if blobs > 1:
            busy.append((i, blobs))
    prev = im
print(f'{len(files)} overlay frames checked against the safe box x {X0}-{X1}, y {Y0}-{Y1}:',
      'all inside' if not outside else f'{len(outside)} frames outside, e.g. {outside[:3]}')
print('frames where two separate things changed at once (frame, blobs):', len(busy), busy[:12])

if a.mp4:
    pr = subprocess.run(['ffprobe', '-v', 'error', '-show_entries',
                         'format=duration:stream=codec_name,width,height,r_frame_rate,nb_frames,pix_fmt,color_space,sample_rate,channels',
                         '-of', 'compact', a.mp4], capture_output=True, text=True).stdout
    print(pr.strip())
    sd = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', a.mp4, '-af', 'silencedetect=noise=-32dB:d=0.25', '-f', 'null', '-'],
                        capture_output=True, text=True).stderr
    ends = [float(x) for x in re.findall(r'silence_end: ([0-9.]+)', sd)]
    print('speech onsets in the delivered audio (silence_end, s):', [round(x, 3) for x in ends])
    if a.sheet and a.times:
        ts = [float(t) for t in a.times.split(',')]
        thumbs = []
        for t in ts:
            raw = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-ss', f'{t:.3f}', '-i', a.mp4, '-frames:v', '1',
                                  '-vf', 'scale=270:480,format=rgb24', '-f', 'rawvideo', '-'], capture_output=True).stdout
            thumbs.append(Image.frombytes('RGB', (270, 480), raw))
        cols = 7; rows = (len(thumbs) + cols - 1) // cols
        sheet = Image.new('RGB', (cols * 276, rows * 512), (30, 30, 30))
        dr = ImageDraw.Draw(sheet); font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 20)
        for k, (t, th) in enumerate(zip(ts, thumbs)):
            x, y = (k % cols) * 276, (k // cols) * 512
            sheet.paste(th, (x + 3, y + 28)); dr.text((x + 6, y + 2), f't = {t:.2f} s', font=font, fill=(230, 230, 230))
        sheet.save(a.sheet)
        print('contact sheet', a.sheet)
