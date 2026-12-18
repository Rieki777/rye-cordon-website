"""Turn the 2x stand-in plate into a 1080x1920 30 fps clip: a slow, linear 2 % push-in centred on the
speaker's head (so a head-anchored halo stays put), plus gentle film grain.

The grain is soft (generated at half resolution and upsampled, so each grain is ~2 px), luminance-only,
strongest in the midtones, and seeded per frame so the clip is reproducible. Soft grain reads as film rather
than sensor noise and keeps the delivered MP4 at a sane bitrate.

Usage: python -I bg_video.py <plate_2x.png> <out.mp4> [seconds=12] [fps=30]
"""
import sys, subprocess
import numpy as np
from PIL import Image

plate_path, out_path = sys.argv[1], sys.argv[2]
secs = float(sys.argv[3]) if len(sys.argv) > 3 else 12.0
fps = int(sys.argv[4]) if len(sys.argv) > 4 else 30
W, H = 1080, 1920
ANCHOR = (540, 760)          # head centre, 1x pixels: stays fixed on screen during the push-in
PUSH = 0.02
GRAIN = 3.2                  # sigma in 8-bit code values, before the midtone weighting

plate = Image.open(plate_path).convert('RGB')
S = plate.width / W
n = int(round(secs * fps))
ff = subprocess.Popen([
    'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '12', '-tune', 'grain', '-r', str(fps),
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    out_path], stdin=subprocess.PIPE)
for i in range(n):
    z = 1.0 + PUSH * (i / (n - 1))
    ax, ay = ANCHOR[0] * S, ANCHOR[1] * S
    w, h = plate.width / z, plate.height / z
    left = ax - (ANCHOR[0] / W) * w
    top = ay - (ANCHOR[1] / H) * h
    frame = np.asarray(plate.resize((W, H), Image.LANCZOS, box=(left, top, left + w, top + h)), np.float32)
    rng = np.random.default_rng(1000 + i)
    g = rng.normal(0.0, 1.0, (H // 2, W // 2)).astype(np.float32)
    g = np.asarray(Image.fromarray(g, 'F').resize((W, H), Image.BILINEAR), np.float32)
    luma = frame.mean(-1, keepdims=True) / 255.0
    weight = 0.55 + 1.8 * luma * (1.0 - luma)          # midtones carry the grain, deep shadows less
    frame = np.clip(frame + GRAIN * g[..., None] * weight, 0, 255)
    ff.stdin.write(frame.astype(np.uint8).tobytes())
ff.stdin.close()
ff.wait()
print('wrote', out_path, n, 'frames', 'exit', ff.returncode)
