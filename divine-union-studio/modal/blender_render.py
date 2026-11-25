"""The Blender station (stations/19-blender): a checked scene body to a still or a clip, on Modal L40S GPUs.

Deployed once with `pnpm modal:deploy:blender` (`modal deploy modal/blender_render.py`,
MODAL_TOKEN_ID and MODAL_TOKEN_SECRET from the environment). The Studio calls it
through shared/providers/adapters/modal.ts, as it calls voice-enhance:

    POST https://<workspace>--blender-render.modal.run/submit
         {"fn": "still", "input": {"job": {...}, "frame": 72, "max_usd": 3}}
         {"fn": "clip",  "input": {"job": {...}, "max_usd": 3}}
    GET  https://<workspace>--blender-render.modal.run/result/<call_id>
         202 {"state": "running"} | 200 PNG or MP4 bytes with x-gpu-seconds | 200 {"state": "failed", "error": ...}
    GET  https://<workspace>--blender-render.modal.run/health

The endpoint needs Modal's proxy auth (Modal-Key, Modal-Secret).

Safety: the body is checked on Python's own AST (blender_kit/guard.py) at
submit and again inside Blender. The functions that run it (still, chunk)
mount no secrets and run with block_network=True. Each Blender run has a
wall-clock limit from max_usd, so a scene can't run up more than about
max_usd however it behaves. clip() never runs the body itself: it hands the
frames to chunk() with starmap and joins the pieces with ffmpeg.

Test without deploying:  modal run modal/blender_render.py::smoke [--out f.png] [--clip]
"""
import json
import math
import pathlib
import subprocess
import sys
import time

import modal

APP_NAME = "blender-render"
BLENDER = "4.5.16"
URL = f"https://download.blender.org/release/Blender4.5/blender-{BLENDER}-linux-x64.tar.xz"
HERE = pathlib.Path(__file__).parent
KIT = HERE / "blender_kit"
FONTS = HERE.parent / "assets" / "fonts"

gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install(
        "curl", "xz-utils", "ffmpeg", "libx11-6", "libxi6", "libxxf86vm1", "libxfixes3", "libxrender1",
        "libxkbcommon0", "libgl1", "libegl1", "libsm6", "libice6", "libglib2.0-0", "libgomp1",
    )
    .run_commands(f"curl -fsSL {URL} | tar -xJ -C /opt && ln -s /opt/blender-{BLENDER}-linux-x64/blender /usr/local/bin/blender")
    .env({"NVIDIA_DRIVER_CAPABILITIES": "all"})
    .add_local_dir(KIT, "/kit", ignore=["__pycache__", "*.pyc"])
    .add_local_dir(FONTS, "/fonts", ignore=["*.txt"])
)
web_image = modal.Image.debian_slim(python_version="3.11").pip_install("fastapi[standard]==0.115.6").add_local_file(KIT / "guard.py", "/kit/guard.py")
app = modal.App(APP_NAME)

GPU = "L40S"
# L40S + 4 cores + 16 GiB, Modal list prices, a second. The Studio's `blender` route uses the same rate.
RATE_PER_S = 0.000542 + 4 * 0.0000131 + 16 * 0.00000222
# What a container costs before Blender starts (boot, image mount), added to each one's measured seconds.
STARTUP_PAD_S = 10
SIZES = {(1080, 1920), (2160, 3840)}
MAX_FRAMES = 240
MAX_RESULT_BYTES = 190 * 1024 * 1024


def _guard():
    sys.path.insert(0, "/kit")
    import guard

    return guard


def job_problems(job):
    """What's wrong with a job's settings (not its body), or an empty list."""
    out = []
    if not isinstance(job, dict):
        return ["the job isn't an object"]
    if (job.get("width"), job.get("height")) not in SIZES:
        out.append("size is 1080x1920 or 2160x3840")
    if not isinstance(job.get("frames"), int) or not 1 <= job["frames"] <= MAX_FRAMES:
        out.append(f"frames is 1 to {MAX_FRAMES}")
    if not isinstance(job.get("samples"), int) or not 1 <= job["samples"] <= 128:
        out.append("samples is 1 to 128")
    if not isinstance(job.get("scale", 100), int) or not 10 <= job.get("scale", 100) <= 100:
        out.append("scale is 10 to 100")
    if job.get("fps", 24) != 24:
        out.append("fps is 24")
    if "chunk_frames" in job and (not isinstance(job["chunk_frames"], int) or not 4 <= job["chunk_frames"] <= 60):
        out.append("chunk_frames is 4 to 60")
    texts = job.get("texts", [])
    if not isinstance(texts, list) or len(texts) > 40 or not all(isinstance(t, str) and len(t) <= 200 for t in texts):
        out.append("texts is up to 40 strings")
    pal = job.get("palette", {})
    if not isinstance(pal, dict) or len(pal) > 24 or not all(isinstance(v, str) and len(v) == 7 and v.startswith("#") for v in pal.values()):
        out.append("palette is up to 24 #RRGGBB colors")
    if not isinstance(job.get("body"), str):
        out.append("body is a string")
    return out


def _render(job, start, end, deadline_s):
    """Blender on frames start..end. Returns (out dir, STUDIO lines). A scene's own problem raises 'scene error: ...'."""
    work = pathlib.Path("/tmp/work")
    out = work / f"out_{start:04d}"
    out.mkdir(parents=True, exist_ok=True)
    (work / "job.json").write_text(json.dumps(job))
    cmd = ["blender", "-b", "--factory-startup", "--python-exit-code", "1", "-P", "/kit/run_scene.py", "--",
           str(work / "job.json"), str(start), str(end), str(out), "/fonts"]
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=max(30, int(deadline_s)))
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"stopped at the {int(deadline_s)} s limit the cap allows")
    text = p.stdout + p.stderr
    err = next((l[len("STUDIO-ERROR "):] for l in text.splitlines() if l.startswith("STUDIO-ERROR ")), None)
    if err:
        raise RuntimeError(err)
    lines = [l for l in text.splitlines() if l.startswith("STUDIO ")]
    if p.returncode != 0:
        tail = [l for l in text.splitlines() if "Error" in l or "Traceback" in l][-6:]
        raise RuntimeError(f"blender exit {p.returncode}: {' | '.join(tail)[:240]}")
    mean = next((float(l.split("mean=")[1]) for l in lines if "mean=" in l), None)
    if mean is not None and mean < 0.002:
        raise RuntimeError("the frame came out black (the GPU or the denoiser failed)")
    return out, lines


@app.function(image=gpu_image, gpu=GPU, cpu=4, memory=16384, timeout=15 * 60, block_network=True)
def still(job: dict, frame: int, deadline_s: int) -> dict:
    """One frame as PNG bytes, and the container seconds it took."""
    t0 = time.time()
    out, lines = _render(job, frame, frame, deadline_s)
    return {"png": (out / f"f_{frame:04d}.png").read_bytes(), "gpu_seconds": round(time.time() - t0 + STARTUP_PAD_S, 2), "log": lines[-6:]}


@app.function(image=gpu_image, gpu=GPU, cpu=4, memory=16384, timeout=30 * 60, block_network=True)
def chunk(job: dict, start: int, end: int, deadline_s: int) -> dict:
    """Frames start..end as one H.264 piece."""
    t0 = time.time()
    out, lines = _render(job, start, end, deadline_s)
    mp4 = out / "chunk.mp4"
    crf = "18" if job["width"] >= 2160 else "17"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(job.get("fps", 24)), "-start_number", str(start), "-i", str(out / "f_%04d.png"),
         "-frames:v", str(end - start + 1), "-c:v", "libx264", "-preset", "slow", "-crf", crf, "-pix_fmt", "yuv420p",
         "-profile:v", "high", "-movflags", "+faststart", str(mp4)],
        check=True,
    )
    return {"start": start, "end": end, "mp4": mp4.read_bytes(), "seconds": time.time() - t0 + STARTUP_PAD_S}


def plan_chunks(job):
    """Frame spans, each about six minutes of rendering at the measured rate."""
    spf = (17.0 if job["width"] >= 2160 else 4.25) * job["samples"] / 96 * (job.get("scale", 100) / 100) ** 2
    size = int(job.get("chunk_frames") or max(8, min(60, math.ceil(340 / max(spf, 0.01)))))
    frames = job["frames"]
    return [(s, min(s + size - 1, frames)) for s in range(1, frames + 1, size)]


@app.function(image=gpu_image, cpu=2, memory=4096, timeout=60 * 60)
def clip(job: dict, max_usd: float) -> dict:
    """The whole clip: chunks across GPU containers (starmap), joined with ffmpeg. Never runs the body itself."""
    t0 = time.time()
    problems = job_problems(job)
    if problems:
        raise ValueError("; ".join(problems))
    spans = plan_chunks(job)
    per_chunk = min(25 * 60, max_usd / RATE_PER_S / len(spans) - STARTUP_PAD_S)
    if per_chunk < 60:
        raise ValueError(f"${max_usd:.2f} is too little for {len(spans)} GPU containers")
    work = pathlib.Path("/tmp/clip")
    work.mkdir(parents=True, exist_ok=True)
    seconds = 0.0
    parts = []
    for r in chunk.starmap([(job, a, b, int(per_chunk)) for a, b in spans]):
        p = work / f"c_{r['start']:04d}.mp4"
        p.write_bytes(r["mp4"])
        parts.append(p)
        seconds += r["seconds"]
    listing = work / "list.txt"
    listing.write_text("".join(f"file '{p}'\n" for p in sorted(parts)))
    final = work / "clip.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", "-movflags", "+faststart", str(final)], check=True)
    if final.stat().st_size > MAX_RESULT_BYTES:
        smaller = work / "clip-small.mp4"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(final), "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(smaller)], check=True)
        final = smaller
    # This container's own time, at its share of the GPU container rate (2 cores and 4 GiB of 4 cores and 16 GiB, no GPU).
    own = (time.time() - t0) * (2 * 0.0000131 + 4 * 0.00000222) / RATE_PER_S
    return {"mp4": final.read_bytes(), "gpu_seconds": round(seconds + own, 2), "chunks": len(spans)}


@app.function(image=web_image)
@modal.asgi_app(label=APP_NAME, requires_proxy_auth=True)
def web():
    from fastapi import FastAPI, HTTPException
    from fastapi.responses import JSONResponse, Response

    guard = _guard()
    api = FastAPI()

    @api.get("/health")
    def health():
        return {"ok": True, "app": APP_NAME, "time": int(time.time())}

    @api.post("/submit")
    def submit(body: dict):
        fn = str(body.get("fn", ""))
        args = dict(body.get("input") or {})
        job = args.get("job")
        problems = job_problems(job)
        if not problems:
            problems = guard.problems(job["body"])
        if problems:
            raise HTTPException(status_code=400, detail="scene refused: " + "; ".join(problems[:8]))
        max_usd = float(args.get("max_usd") or 0)
        if not 0 < max_usd <= 20:
            raise HTTPException(status_code=400, detail="max_usd is over 0 and at most 20")
        if fn == "still":
            frame = int(args.get("frame") or 1)
            if not 1 <= frame <= job["frames"]:
                raise HTTPException(status_code=400, detail="frame is in the clip")
            deadline = max(60, min(600, int(max_usd / RATE_PER_S - STARTUP_PAD_S)))
            call = still.spawn(job, frame, deadline)
        elif fn == "clip":
            call = clip.spawn(job, max_usd)
        else:
            raise HTTPException(status_code=400, detail="unknown function")
        return {"call_id": call.object_id}

    @api.get("/result/{call_id}")
    def result(call_id: str):
        call = modal.FunctionCall.from_id(call_id)
        try:
            out = call.get(timeout=0)
        except TimeoutError:
            return JSONResponse({"state": "running"}, status_code=202)
        except Exception as err:  # the function raised: the job failed
            return JSONResponse({"state": "failed", "error": str(err)[:300]}, status_code=200)
        headers = {"x-gpu-seconds": str(out["gpu_seconds"])}
        if "png" in out:
            return Response(content=out["png"], media_type="image/png", headers=headers)
        return Response(content=out["mp4"], media_type="video/mp4", headers=headers)

    return api


# ---- smoke test (modal run, no deploy) ------------------------------------------------

SMOKE_BODY = """
kit.room(floor="ink", wall="plum")
top = kit.pedestal(location=(0.35, 0, 0), radius=0.3, height=0.6)
kit.product(kind="jar", label="THE MOST DIVINE YOGURT™", location=top, height=0.3)
kit.glow(location=(-0.25, 0, 1.25), radius=0.45, tint="gold", strength=5)
kit.flower_of_life(location=(-0.25, 0.2, 1.25), radius=0.12, rings=2, tint="gold")
kit.counter("11,111", location=(0, -0.2, 1.75), size=0.22)
kit.camera_push(start=(0, -4.6, 1.2), end=(0, -3.8, 1.1), target=(0, 0, 1.0))
kit.three_point(target=(0, 0, 1.0))
"""
# Every kit function the smoke body doesn't call, in one scene (modal run ...::smoke --tour).
TOUR_BODY = """
kit.room(floor="ink", wall="plum", rug="oxblood")
kit.candles(count=4, radius=1.0, y=2.2)
b = kit.cube(location=(-0.6, 0, 0.25), size=0.5, material=kit.velvet("ivory"))
kit.spin(b, speed=0.01)
s = kit.sphere(location=(0.6, 0, 0.3), radius=0.2, material=kit.glass("white"))
kit.bob(s, amount=0.03, period=2)
c = kit.cylinder(location=(0, 0.6, 0.2), radius=0.15, depth=0.4, material=kit.marble("ivory"))
kit.breathe(c, amount=0.05, period=2)
kit.torus(location=(0, 0, 1.4), radius=0.3, thickness=0.02, material=kit.gold(0.3), rotation=(90, 0, 0))
kit.plane(location=(0, 1.5, 0.01), size=1.0, material=kit.matte("greige"))
kit.place(b, location=(-0.6, 0, 0.3), rotation=(0, 0, 15), scale=0.9)
kit.halo(location=(0, 0, 1.9), radius=0.25)
kit.ring(location=(0, 0, 1.2), radius=0.5, tilt=60)
kit.motes(center=(0, 0, 1.0), count=40, radius=0.8)
kit.product(kind="bottle", label="ELIXIR OF ADJACENCY", location=(0.3, -0.3, 0), height=0.3)
kit.product(kind="box", label="FIELD KIT", location=(-0.3, -0.3, 0), height=0.25)
kit.text("11,111 LIFETIMES", location=(0, 0, 2.3), size=0.12)
kit.light(kind="POINT", location=(1, -1, 2), energy=40, tint="warm", size=0.5)
kit.camera_push(start=(0, -5.0, 1.3), end=(0, -4.2, 1.2), target=(0, 0, 1.0), lens=35)
"""
MALICIOUS = [
    "import os\nos.system('id')",
    "__import__('os').system('id')",
    "kit.text.__globals__['bpy']",
    "bpy.ops.wm.quit_blender()",
    "x = bpy\nx.utils",
    "getattr(kit, 'os')",
    "open('/etc/passwd').read()",
    "f'{kit}'",
]


@app.local_entrypoint()
def smoke(out: str = "", frame: int = 12, clip_too: bool = False, tour: bool = False):
    sys.path.insert(0, str(KIT))
    import guard

    body = TOUR_BODY if tour else SMOKE_BODY
    for bad in MALICIOUS:
        if not guard.problems(bad):
            raise SystemExit(f"STUDIO-SMOKE guard let through: {bad!r}")
    if guard.problems(body):
        raise SystemExit(f"STUDIO-SMOKE guard refused the smoke body: {guard.problems(body)}")
    job = {
        "body": body,
        "texts": guard.strings(body),
        "palette": {"ivory": "#F4EDE1", "ink": "#1E1A16", "gold": "#B08D57", "greige": "#DDD5C8"},
        "font": "Newsreader-VF.ttf",
        "width": 1080, "height": 1920, "scale": 25, "samples": 8, "fps": 24, "frames": 24, "seed": 11111,
    }
    t0 = time.time()
    r = still.remote(job, frame, 300)
    if out:
        pathlib.Path(out).write_bytes(r["png"])
    print(f"STUDIO-SMOKE still ok bytes={len(r['png'])} gpu_seconds={r['gpu_seconds']} usd={r['gpu_seconds'] * RATE_PER_S:.4f} wall={time.time() - t0:.0f}")
    for line in r.get("log", []):
        print(f"STUDIO-SMOKE {line}")
    if clip_too:
        c = clip.remote({**job, "frames": 16, "chunk_frames": 8}, 0.5)
        if out:
            pathlib.Path(out).with_suffix(".mp4").write_bytes(c["mp4"])
        print(f"STUDIO-SMOKE clip ok bytes={len(c['mp4'])} chunks={c['chunks']} gpu_seconds={c['gpu_seconds']} usd={c['gpu_seconds'] * RATE_PER_S:.4f}")
