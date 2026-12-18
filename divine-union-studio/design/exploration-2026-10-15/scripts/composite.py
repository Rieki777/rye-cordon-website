"""Hybrid step 2: composite a HyperFrames overlay (RGBA PNG sequence) over footage with one ffmpeg encode.

  python -I composite.py <overlay_dir> <background: standin|testvideo> <out.mp4> [--start 17.0] [--secs 12]

* standin   = work/bg/bg_12s.mp4 (the 1080x1920 warm interior plate, push-in and grain baked in)
* testvideo = testvideos/divine-union-test-short.mp4, the same window, scaled to 1920 high and centre-cropped to 9:16
Audio always comes from the test video window (mono AAC -> dual-mono stereo, level untouched).
Compositing happens in planar RGB with explicit BT.709 conversions both ways, so the overlay's colours land
exactly (ffmpeg would otherwise convert the PNGs with BT.601). Opaque frames that HyperFrames wrote as RGB
(full-frame cards) are rewritten as RGBA first, so the PNG stream never changes pixel format mid-clip.
"""
import argparse, glob, os, pathlib, subprocess, time
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
DESIGN = HERE.parent
TEST = (DESIGN.parent / 'testvideos' / 'divine-union-test-short.mp4').resolve()

ap = argparse.ArgumentParser()
ap.add_argument('overlay'); ap.add_argument('background', choices=['standin', 'testvideo']); ap.add_argument('out')
ap.add_argument('--start', type=float, default=17.0); ap.add_argument('--secs', type=float, default=12.0)
a = ap.parse_args()

frames = sorted(glob.glob(os.path.join(a.overlay, 'frame_*.png')))
fixed = 0
for f in frames:
    im = Image.open(f)
    if im.mode != 'RGBA':
        im.convert('RGBA').save(f); fixed += 1

if a.background == 'standin':
    bg_in = ['-i', str(DESIGN / 'work' / 'bg' / 'bg_12s.mp4')]
    bg_chain = '[0:v]scale=in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int,format=gbrp[bg]'
else:
    bg_in = ['-ss', f'{a.start}', '-t', f'{a.secs}', '-i', str(TEST)]
    bg_chain = ('[0:v]scale=-2:1920:flags=lanczos,crop=1080:1920,setsar=1,'
                'scale=in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int,format=gbrp[bg]')
fc = ';'.join([
    bg_chain,
    '[1:v]format=gbrap[ov]',
    '[bg][ov]overlay=format=gbrp:eof_action=pass[c]',
    '[c]scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p[v]',
    '[2:a]aresample=48000,pan=stereo|FL=c0|FR=c0[a]',
])
cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *bg_in,
       '-framerate', '30', '-start_number', '1', '-i', os.path.join(a.overlay, 'frame_%06d.png'),
       '-ss', f'{a.start}', '-t', f'{a.secs}', '-i', str(TEST),
       '-filter_complex', fc, '-map', '[v]', '-map', '[a]', '-t', f'{a.secs}',
       '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
       '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-r', '30',
       '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', a.out]
t0 = time.time()
subprocess.run(cmd, check=True)
print(f'wrote {a.out} in {time.time() - t0:.1f} s (overlay frames {len(frames)}, {fixed} rewritten as RGBA)')
