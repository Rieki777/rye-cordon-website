"""Builds one checked scene spec inside Blender and renders frames (stations/19-blender).

  blender -b --factory-startup --python-exit-code 1 -P run_scene.py -- job.json start end out_dir font_dir

job.json: {"spec", "palette", "font", "width", "height", "scale", "samples",
"fps", "frames", "seed"}. The spec is data: it is checked against
scene.schema.json (spec.py), then build.py turns it into kit calls. No
part of the job is ever run as code. Render settings, the frame range and
the output path are set after the build, with any animation on the scene and
world cleared first, so nothing in the scene can change them. Every line for
the caller starts with STUDIO; a scene problem is one line
"STUDIO-ERROR scene error: ...". The caller's subprocess deadline is the hard
stop on everything here, C-level work included.
"""
import json
import os
import sys
import time
import traceback

import bpy

KIT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, KIT_DIR)
import spec as spec_check  # noqa: E402


def say(line):
    print(f"STUDIO {line}", flush=True)


def fail(message):
    print(f"STUDIO-ERROR {message}"[:600].replace("\n", " "), flush=True)
    sys.exit(3)


args = sys.argv[sys.argv.index("--") + 1:]
with open(args[0], encoding="utf-8") as fh:
    job = json.load(fh)
start, end, out_dir = int(args[1]), int(args[2]), args[3]
font_dir = args[4] if len(args) > 4 else os.path.join(KIT_DIR, "fonts")
scene_spec = job["spec"]

try:
    spec_check.check(scene_spec)
except spec_check.SpecRefused as err:
    fail(str(err))

bpy.ops.wm.read_factory_settings(use_empty=True)
import kit  # noqa: E402
import build  # noqa: E402

kit._setup(job, font_dir)
t0 = time.time()
try:
    build.build(scene_spec)
    kit._finish()
except kit.SceneError as err:
    fail(f"scene error: {err}")
except Exception as err:  # a kit bug or a Blender refusal: one line, so the take fails clearly
    tb = traceback.extract_tb(err.__traceback__)
    where = f" ({os.path.basename(tb[-1].filename)}:{tb[-1].lineno})" if tb else ""
    fail(f"scene error: {type(err).__name__}: {err}{where}")
say(f"built in {time.time() - t0:.1f} s, {len(bpy.data.objects)} objects")

# ---- render settings: the runner's alone --------------------------------------------
scene = bpy.context.scene
# Nothing animates the scene or the world: a keyframe or driver there could change the size, samples or frames.
scene.animation_data_clear()
if scene.world:
    scene.world.animation_data_clear()
r = scene.render
r.engine = "CYCLES"
r.resolution_x, r.resolution_y = int(job["width"]), int(job["height"])
r.resolution_percentage = max(10, min(100, int(job.get("scale", 100))))
r.fps = int(job.get("fps", 24))
r.use_motion_blur = False
r.film_transparent = False
r.use_persistent_data = True
r.image_settings.file_format = "PNG"
r.image_settings.color_depth = "8"
r.image_settings.compression = 15
scene.frame_start, scene.frame_end = 1, int(job["frames"])
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass

cy = scene.cycles
prefs = bpy.context.preferences.addons["cycles"].preferences
device = "CPU"
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            device = kind
            break
    except TypeError:
        continue
cy.device = "GPU" if device != "CPU" else "CPU"
cy.samples = max(1, min(256, int(job.get("samples", 96))))
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.02
cy.use_denoising = True
# The OptiX denoiser fails to start in Modal's containers and blacks out frames; OIDN runs on the GPU too.
cy.denoiser = "OPENIMAGEDENOISE"
try:
    cy.denoising_use_gpu = True
except AttributeError:
    pass
cy.max_bounces = 6
cy.diffuse_bounces = 3
cy.glossy_bounces = 3
cy.transmission_bounces = 6
cy.volume_bounces = 0
cy.volume_step_rate = 2.0
cy.caustics_reflective = False
cy.caustics_refractive = False
cy.seed = int(job.get("seed", 11111)) % 100000
say(f"uid={os.getuid()} device={device} frames={start}-{end} samples={cy.samples} size={r.resolution_x}x{r.resolution_y}@{r.resolution_percentage}%")

os.makedirs(out_dir, exist_ok=True)
for f in range(start, end + 1):
    scene.frame_set(f)
    kit._tick(f)
    r.filepath = os.path.join(out_dir, f"f_{f:04d}.png")
    tf = time.time()
    bpy.ops.render.render(write_still=True)
    say(f"frame {f} {time.time() - tf:.2f} s")

# A black first frame means the GPU or the denoiser failed silently (the OptiX gotcha): say its brightness.
img = bpy.data.images.load(os.path.join(out_dir, f"f_{start:04d}.png"), check_existing=False)
img.scale(48, 85)
px = list(img.pixels[:])
lum = [0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] for i in range(0, len(px), 4)]
say(f"mean={sum(lum) / max(1, len(lum)):.4f}")
