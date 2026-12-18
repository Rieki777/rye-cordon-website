"""The Blender station (stations/19-blender): a checked scene spec to a still or a clip, on Modal L40S GPUs.

Deployed once with `pnpm modal:deploy:blender` (`modal deploy modal/blender_render.py`,
MODAL_TOKEN_ID and MODAL_TOKEN_SECRET from the environment). The Studio calls it
through shared/providers/adapters/modal.ts, as it calls voice-enhance:

    POST https://<workspace>--blender-render.modal.run/submit
         {"fn": "still", "input": {"job": {...}, "frame": 72, "max_usd": 0.06}}
         {"fn": "clip",  "input": {"job": {...}, "max_usd": 0.70}}
    GET  https://<workspace>--blender-render.modal.run/result/<call_id>
         202 {"state": "running"} | 200 PNG or MP4 bytes with x-gpu-seconds
         | 200 {"state": "failed", "error": ..., "gpu_seconds": n}
    POST https://<workspace>--blender-render.modal.run/cancel/<call_id>
    GET  https://<workspace>--blender-render.modal.run/health

The endpoint needs Modal's proxy auth (Modal-Key, Modal-Secret).

No model-written code runs here. The job's `spec` is a `scene/1` JSON spec,
checked against blender_kit/scene.schema.json at submit and again in Blender,
then turned into kit calls by blender_kit/build.py. still() and chunk() mount
no secrets, block the network, can't reach other Modal resources, take one
input per container, and run Blender as an unprivileged user. Each Blender
run has a wall-clock deadline from max_usd (the Studio's estimate times its
hard-stop factor), and every function reports the GPU seconds it spent, on
failure too, so the Studio's ledger settles at what was really used.

Test without deploying:  modal run modal/blender_render.py::smoke [--out f.png] [--clip-too] [--measure]
"""
import json
import math
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import time

import modal

APP_NAME = "blender-render"
BLENDER = "4.5.16"
URL = f"https://download.blender.org/release/Blender4.5/blender-{BLENDER}-linux-x64.tar.xz"
HERE = pathlib.Path(__file__).parent
KIT = HERE / "blender_kit"
FONTS = HERE.parent / "assets" / "fonts"
RUN_AS = "studio"

gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install(
        "curl", "xz-utils", "ffmpeg", "libx11-6", "libxi6", "libxxf86vm1", "libxfixes3", "libxrender1",
        "libxkbcommon0", "libgl1", "libegl1", "libsm6", "libice6", "libglib2.0-0", "libgomp1",
    )
    .run_commands(f"curl -fsSL {URL} | tar -xJ -C /opt && ln -s /opt/blender-{BLENDER}-linux-x64/blender /usr/local/bin/blender")
    .env({"NVIDIA_DRIVER_CAPABILITIES": "all"})
    .run_commands(f"useradd --create-home --shell /usr/sbin/nologin {RUN_AS}")
    .add_local_dir(KIT, "/kit", ignore=["__pycache__", "*.pyc"])
    .add_local_dir(FONTS, "/fonts", ignore=["*.txt"])
)
web_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("fastapi[standard]==0.115.6")
    .add_local_file(KIT / "spec.py", "/kit/spec.py")
    .add_local_file(KIT / "scene.schema.json", "/kit/scene.schema.json")
)
app = modal.App(APP_NAME)

GPU = "L40S"
# L40S + 4 cores + 16 GiB, Modal list prices, a second. The Studio's `blender` route uses the same rate.
RATE_PER_S = 0.000542 + 4 * 0.0000131 + 16 * 0.00000222
# What a container costs before Blender starts (boot, image mount), added to each one's measured seconds.
STARTUP_PAD_S = 10
# The cost model's numbers (stations/19-blender/cost.ts): seconds a frame at 4K and 96 samples, and each container's overhead.
SEC_PER_FRAME_4K = 17.0
SEC_PER_FRAME_1080 = 4.25
CONTAINER_OVERHEAD_S = 30
SIZES = {(1080, 1920), (2160, 3840)}
MAX_FRAMES = 240
MAX_RESULT_BYTES = 190 * 1024 * 1024
CLIP_TIMEOUT_S = 60 * 60


def _kit():
    sys.path.insert(0, "/kit")
    import spec

    return spec


def job_problems(job):
    """What's wrong with a job's settings, or an empty list. stations/19-blender/station.ts modalJob mirrors these."""
    out = []
    if not isinstance(job, dict):
        return ["the job isn't an object"]
    if not isinstance(job.get("spec"), dict):
        out.append("spec is an object")
    if (job.get("width"), job.get("height")) not in SIZES:
        out.append("size is 1080x1920 or 2160x3840")
    if not isinstance(job.get("frames"), int) or not 1 <= job["frames"] <= MAX_FRAMES:
        out.append(f"frames is 1 to {MAX_FRAMES}")
    elif isinstance(job.get("spec"), dict) and job["frames"] != job["spec"].get("seconds", 0) * 24:
        out.append("frames is the spec's seconds at 24 fps")
    if not isinstance(job.get("samples"), int) or not 1 <= job["samples"] <= 128:
        out.append("samples is 1 to 128")
    if not isinstance(job.get("scale", 100), int) or not 10 <= job.get("scale", 100) <= 100:
        out.append("scale is 10 to 100")
    if job.get("fps", 24) != 24:
        out.append("fps is 24")
    if "chunk_frames" in job and (not isinstance(job["chunk_frames"], int) or not 4 <= job["chunk_frames"] <= 60):
        out.append("chunk_frames is 4 to 60")
    pal = job.get("palette", {})
    if not isinstance(pal, dict) or len(pal) > 24 or not all(isinstance(v, str) and len(v) == 7 and v.startswith("#") for v in pal.values()):
        out.append("palette is up to 24 #RRGGBB colors")
    font = job.get("font")
    if font is not None and (not isinstance(font, str) or not font.endswith((".ttf", ".otf")) or not all(c.isalnum() or c in "._-" for c in font)):
        out.append("font is a file name in assets/fonts")
    return out


def _spf(job):
    full = SEC_PER_FRAME_4K if job["width"] >= 2160 else SEC_PER_FRAME_1080
    return full * job["samples"] / 96 * (job.get("scale", 100) / 100) ** 2


def plan_chunks(job):
    """Frame spans, each about six minutes of rendering at the cost model's rate."""
    size = int(job.get("chunk_frames") or max(8, min(60, math.ceil(340 / max(_spf(job), 0.01)))))
    frames = job["frames"]
    return [(s, min(s + size - 1, frames)) for s in range(1, frames + 1, size)]


def _blender_user():
    """The unprivileged user Blender runs as. Missing (an image built without it) is an error: never root."""
    import pwd

    try:
        user = pwd.getpwnam(RUN_AS)
    except KeyError:
        raise RuntimeError(f"the image has no {RUN_AS} user, so Blender won't run (it never runs as root)")
    if user.pw_uid == 0:
        raise RuntimeError(f"{RUN_AS} is root, so Blender won't run")
    return user


def _render(job, start, end, deadline_s):
    """Blender on frames start..end in a fresh work folder. Returns (folder, STUDIO lines); the caller deletes the folder."""
    user = _blender_user()
    work = pathlib.Path(tempfile.mkdtemp(prefix="blender-"))
    out = work / "out"
    out.mkdir()
    (work / "job.json").write_text(json.dumps(job))
    for p in (work, out):
        os.chown(p, user.pw_uid, user.pw_gid)
    cmd = ["blender", "-b", "--factory-startup", "--python-exit-code", "1", "-P", "/kit/run_scene.py", "--",
           str(work / "job.json"), str(start), str(end), str(out), "/fonts"]
    env = {**os.environ, "HOME": user.pw_dir}
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=max(20, int(deadline_s)), user=user.pw_uid, group=user.pw_gid, env=env)
    except subprocess.TimeoutExpired:
        shutil.rmtree(work, ignore_errors=True)
        raise RuntimeError(f"stopped at its {int(deadline_s)} s limit")
    text = p.stdout + p.stderr
    err = next((l[len("STUDIO-ERROR "):] for l in text.splitlines() if l.startswith("STUDIO-ERROR ")), None)
    if err:
        shutil.rmtree(work, ignore_errors=True)
        raise RuntimeError(err)
    lines = [l for l in text.splitlines() if l.startswith("STUDIO ")]
    if p.returncode != 0:
        shutil.rmtree(work, ignore_errors=True)
        tail = [l for l in text.splitlines() if "Error" in l or "Traceback" in l][-6:]
        raise RuntimeError(f"blender exit {p.returncode}: {' | '.join(tail)[:240]}")
    mean = next((float(l.split("mean=")[1]) for l in lines if "mean=" in l), None)
    if mean is not None and mean < 0.002:
        shutil.rmtree(work, ignore_errors=True)
        raise RuntimeError("the frame came out black (the GPU or the denoiser failed)")
    return work, lines


GPU_FN = dict(image=gpu_image, gpu=GPU, cpu=4, memory=16384, block_network=True, restrict_modal_access=True, single_use_containers=True)


@app.function(timeout=15 * 60, **GPU_FN)
def still(job: dict, frame: int, deadline_s: int) -> dict:
    """One frame as PNG bytes. Never raises: a failure comes back with the seconds it spent."""
    t0 = time.time()
    try:
        work, lines = _render(job, frame, frame, deadline_s)
        png = (work / "out" / f"f_{frame:04d}.png").read_bytes()
        shutil.rmtree(work, ignore_errors=True)
        return {"png": png, "gpu_seconds": round(time.time() - t0 + STARTUP_PAD_S, 2), "log": lines[-6:]}
    except Exception as err:
        return {"error": str(err)[:300], "gpu_seconds": round(time.time() - t0 + STARTUP_PAD_S, 2)}


@app.function(timeout=30 * 60, **GPU_FN)
def chunk(job: dict, start: int, end: int, deadline_s: int) -> dict:
    """Frames start..end as one H.264 piece. Never raises: a failure comes back with the seconds it spent."""
    t0 = time.time()
    try:
        work, lines = _render(job, start, end, deadline_s)
        mp4 = work / "chunk.mp4"
        crf = "18" if job["width"] >= 2160 else "17"
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(job.get("fps", 24)), "-start_number", str(start), "-i", str(work / "out" / "f_%04d.png"),
             "-frames:v", str(end - start + 1), "-c:v", "libx264", "-preset", "slow", "-crf", crf, "-pix_fmt", "yuv420p",
             "-profile:v", "high", "-movflags", "+faststart", str(mp4)],
            check=True, timeout=600,
        )
        data = mp4.read_bytes()
        shutil.rmtree(work, ignore_errors=True)
        return {"start": start, "end": end, "mp4": data, "seconds": time.time() - t0 + STARTUP_PAD_S, "log": lines[-4:]}
    except Exception as err:
        return {"start": start, "end": end, "error": str(err)[:300], "seconds": time.time() - t0 + STARTUP_PAD_S}


def chunk_deadlines(job, spans, max_usd):
    """Each chunk's Blender deadline: the budget shared by each chunk's share of the estimate, less its start."""
    budget = max_usd / RATE_PER_S
    weights = [(b - a + 1) * _spf(job) + CONTAINER_OVERHEAD_S for a, b in spans]
    total = sum(weights)
    return [int(budget * w / total - STARTUP_PAD_S) for w in weights]


@app.function(image=gpu_image, cpu=2, memory=4096, timeout=CLIP_TIMEOUT_S)
def clip(job: dict, max_usd: float) -> dict:
    """The whole clip: chunks across GPU containers (starmap), joined with ffmpeg. Never runs the scene itself.
    Never raises: a failure comes back with every second spent, a lost chunk counted at its deadline."""
    t0 = time.time()
    seconds = 0.0
    work = pathlib.Path(tempfile.mkdtemp(prefix="clip-"))
    try:
        problems = job_problems(job)
        if problems:
            raise ValueError("; ".join(problems))
        spans = plan_chunks(job)
        deadlines = chunk_deadlines(job, spans, max_usd)
        if min(deadlines) < 20:
            raise ValueError(f"${max_usd:.2f} is too little for {len(spans)} GPU containers")
        parts, errors = [], []
        args = [(job, a, b, d) for (a, b), d in zip(spans, deadlines)]
        results = list(chunk.starmap(args, return_exceptions=True))
        for (a, b), d, r in zip(spans, deadlines, results):
            if isinstance(r, BaseException) or not isinstance(r, dict):
                seconds += d + STARTUP_PAD_S
                errors.append(f"frames {a}-{b}: {str(r)[:120]}")
                continue
            seconds += r["seconds"]
            if "error" in r:
                errors.append(f"frames {a}-{b}: {r['error']}")
                continue
            p = work / f"c_{r['start']:04d}.mp4"
            p.write_bytes(r["mp4"])
            parts.append(p)
        if errors:
            raise RuntimeError(errors[0] if len(errors) == 1 else f"{len(errors)} chunks failed; first: {errors[0]}")
        listing = work / "list.txt"
        listing.write_text("".join(f"file '{p}'\n" for p in sorted(parts)))
        final = work / "clip.mp4"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", "-movflags", "+faststart", str(final)], check=True, timeout=600)
        if final.stat().st_size > MAX_RESULT_BYTES:
            smaller = work / "clip-small.mp4"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(final), "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(smaller)], check=True, timeout=1200)
            final = smaller
        data = final.read_bytes()
        return {"mp4": data, "gpu_seconds": round(seconds + _own(t0), 2), "chunks": len(spans)}
    except Exception as err:
        return {"error": str(err)[:300], "gpu_seconds": round(seconds + _own(t0), 2)}
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _own(t0):
    # This container's own time, at its share of the GPU container rate (2 cores and 4 GiB, no GPU).
    return (time.time() - t0) * (2 * 0.0000131 + 4 * 0.00000222) / RATE_PER_S


@app.function(image=web_image)
@modal.asgi_app(label=APP_NAME, requires_proxy_auth=True)
def web():
    from fastapi import FastAPI, HTTPException
    from fastapi.responses import JSONResponse, Response

    spec = _kit()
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
            problems = spec.spec_errors(job["spec"])
        if problems:
            raise HTTPException(status_code=400, detail="spec refused: " + "; ".join(problems[:8]))
        max_usd = float(args.get("max_usd") or 0)
        if not 0 < max_usd <= 20:
            raise HTTPException(status_code=400, detail="max_usd is over 0 and at most 20")
        if fn == "still":
            frame = int(args.get("frame") or 1)
            if not 1 <= frame <= job["frames"]:
                raise HTTPException(status_code=400, detail="frame is in the clip")
            deadline = int(max_usd / RATE_PER_S - STARTUP_PAD_S)
            if deadline < 20:
                raise HTTPException(status_code=400, detail="max_usd is too little for one still")
            call = still.spawn(job, frame, min(deadline, 14 * 60))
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
        except Exception as err:  # the function itself died (its timeout, a lost container): no seconds known
            return JSONResponse({"state": "failed", "error": str(err)[:300]}, status_code=200)
        if "error" in out:
            return JSONResponse({"state": "failed", "error": out["error"], "gpu_seconds": out["gpu_seconds"]}, status_code=200)
        headers = {"x-gpu-seconds": str(out["gpu_seconds"])}
        if "png" in out:
            return Response(content=out["png"], media_type="image/png", headers=headers)
        return Response(content=out["mp4"], media_type="video/mp4", headers=headers)

    @api.post("/cancel/{call_id}")
    def cancel(call_id: str):
        modal.FunctionCall.from_id(call_id).cancel()
        return {"ok": True}

    return api


# ---- smoke test (modal run, no deploy) ------------------------------------------------

PALETTE = {"ivory": "#F4EDE1", "ink": "#1E1A16", "gold": "#B08D57", "greige": "#DDD5C8"}


def _job(spec, width=1080, height=1920, scale=25, samples=8):
    return {"spec": spec, "palette": PALETTE, "font": "Newsreader-VF.ttf", "width": width, "height": height,
            "scale": scale, "samples": samples, "fps": 24, "frames": spec["seconds"] * 24, "seed": 11111}


@app.local_entrypoint()
def smoke(out: str = "", frame: int = 48, clip_too: bool = False, tour: bool = False, measure: bool = False):
    sys.path.insert(0, str(KIT))
    import spec as spec_check

    s = json.loads((KIT / "samples" / ("tour.json" if tour else "smoke.json")).read_text(encoding="utf-8"))
    found = spec_check.spec_errors(s)
    if found:
        raise SystemExit(f"STUDIO-SMOKE the sample spec is refused: {found}")
    job = _job(s)
    if job_problems(job):
        raise SystemExit(f"STUDIO-SMOKE job problems: {job_problems(job)}")
    t0 = time.time()
    r = still.remote(job, frame, 240)
    if "error" in r:
        raise SystemExit(f"STUDIO-SMOKE still failed: {r['error']} gpu_seconds={r['gpu_seconds']}")
    if out:
        pathlib.Path(out).write_bytes(r["png"])
    print(f"STUDIO-SMOKE still ok bytes={len(r['png'])} gpu_seconds={r['gpu_seconds']} usd={r['gpu_seconds'] * RATE_PER_S:.4f} wall={time.time() - t0:.0f}")
    for line in r.get("log", []):
        print(f"STUDIO-SMOKE {line}")
    if clip_too:
        c = clip.remote({**job, "chunk_frames": 48}, 0.5)
        if "error" in c:
            raise SystemExit(f"STUDIO-SMOKE clip failed: {c['error']} gpu_seconds={c['gpu_seconds']}")
        if out:
            pathlib.Path(out).with_suffix(".mp4").write_bytes(c["mp4"])
        print(f"STUDIO-SMOKE clip ok bytes={len(c['mp4'])} chunks={c['chunks']} gpu_seconds={c['gpu_seconds']} usd={c['gpu_seconds'] * RATE_PER_S:.4f}")
    if measure:
        # The cost model's 1080x1920 rate: three full-size frames at 96 samples in one container.
        m = chunk.remote(_job(s, scale=100, samples=96), 1, 3, 600)
        if "error" in m:
            raise SystemExit(f"STUDIO-SMOKE measure failed: {m['error']}")
        print(f"STUDIO-SMOKE measure seconds={m['seconds']:.1f} usd={m['seconds'] * RATE_PER_S:.4f}")
        for line in m.get("log", []):
            print(f"STUDIO-SMOKE {line}")
