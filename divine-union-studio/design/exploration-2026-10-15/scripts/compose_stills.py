"""Style frames: composite chosen frames of a rendered overlay PNG sequence over the stand-in footage.

  python -I compose_stills.py <overlay_dir> <overlay_fps> <bg.mp4> <out_dir> <prefix> name=t [name=t ...]

The background frame is decoded with an explicit BT.709 matrix (the same conversion the MP4 composite uses),
then the straight-alpha RGBA overlay is alpha-composited on top in sRGB, as ffmpeg's overlay does.
"""
import sys, subprocess, pathlib
from PIL import Image

ovl_dir, fps, bg, out_dir, prefix = pathlib.Path(sys.argv[1]), float(sys.argv[2]), sys.argv[3], pathlib.Path(sys.argv[4]), sys.argv[5]
out_dir.mkdir(parents=True, exist_ok=True)
for spec in sys.argv[6:]:
    name, t = spec.split('=')
    t = float(t)
    idx = int(round(t * fps)) + 1                      # frame_000001.png is t = 0
    ovl = Image.open(ovl_dir / f'frame_{idx:06d}.png').convert('RGBA')
    bt = min(t, 11.9)
    raw = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-ss', f'{bt:.3f}', '-i', bg, '-frames:v', '1',
                          '-vf', 'scale=in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int,format=rgb24',
                          '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    base = Image.frombytes('RGB', (1080, 1920), raw).convert('RGBA')
    base.alpha_composite(ovl)
    path = out_dir / f'{prefix}_{name}.png'
    base.convert('RGB').save(path, optimize=True)
    print(path, f'(overlay frame {idx}, t={t})')
