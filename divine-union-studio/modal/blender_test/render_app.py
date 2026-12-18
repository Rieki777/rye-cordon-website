"""Blender test render on Modal GPUs (L40S). Not deployed: run with `modal run`.

  modal run render_app.py::probe     -> 2 frames at 4K, one still back, seconds per frame
  modal run render_app.py::film --samples N --chunks C   -> the 10 s film in C parallel chunks

Cost guard: every container has a hard timeout, and film() refuses to launch
when chunks x timeout x the L40S rate (plus CPU and memory) could pass $10.
"""
import os
import pathlib
import subprocess
import time

import modal

BLENDER = "4.5.16"
URL = f"https://download.blender.org/release/Blender4.5/blender-{BLENDER}-linux-x64.tar.xz"

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install(
        "curl", "xz-utils", "ffmpeg", "libx11-6", "libxi6", "libxxf86vm1", "libxfixes3", "libxrender1",
        "libxkbcommon0", "libgl1", "libegl1", "libsm6", "libice6", "libglib2.0-0", "libgomp1",
    )
    .run_commands(f"curl -fsSL {URL} | tar -xJ -C /opt && ln -s /opt/blender-{BLENDER}-linux-x64/blender /usr/local/bin/blender")
    .env({"NVIDIA_DRIVER_CAPABILITIES": "all"})
)
app = modal.App("du-blender-test", image=image)

GPU = "L40S"
TIMEOUT_S = 20 * 60
RATE_PER_S = 0.000542 + 4 * 0.0000131 + 16 * 0.00000222  # L40S + 4 cores + 16 GiB, Modal list prices
CAP_USD = 10.0


def _render(scene_src: str, start: int, end: int, samples: int, scale: int) -> tuple[pathlib.Path, str, float]:
    work = pathlib.Path("/tmp/work")
    out = work / "out"
    out.mkdir(parents=True, exist_ok=True)
    (work / "scene.py").write_text(scene_src)
    t0 = time.time()
    p = subprocess.run(
        ["blender", "-b", "--factory-startup", "-P", str(work / "scene.py"), "--",
         "--start", str(start), "--end", str(end), "--samples", str(samples), "--scale", str(scale), "--out", str(out)],
        capture_output=True, text=True,
    )
    secs = time.time() - t0
    log = "\n".join([l for l in (p.stdout + p.stderr).splitlines() if "STUDIO" in l or "Error" in l or "Traceback" in l][-30:])
    if p.returncode != 0:
        raise RuntimeError(f"blender exit {p.returncode}\n{log}\n{(p.stdout + p.stderr)[-3000:]}")
    return out, log, secs


@app.function(gpu=GPU, cpu=4, memory=16384, timeout=TIMEOUT_S)
def still(scene_src: str, frames: list[int], samples: int, scale: int) -> dict:
    t_all = time.time()
    results = []
    for f in frames:
        out, log, secs = _render(scene_src, f, f, samples, scale)
        results.append({"frame": f, "seconds": secs, "png": (out / f"f_{f:04d}.png").read_bytes(), "log": log})
    return {"results": results, "container_seconds": time.time() - t_all}


@app.function(gpu=GPU, cpu=4, memory=16384, timeout=TIMEOUT_S)
def chunk(scene_src: str, start: int, end: int, samples: int, scale: int) -> dict:
    t_all = time.time()
    out, log, secs = _render(scene_src, start, end, samples, scale)
    mp4 = out / "chunk.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-start_number", str(start), "-i", str(out / "f_%04d.png"),
         "-frames:v", str(end - start + 1), "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-pix_fmt", "yuv420p",
         "-profile:v", "high", "-movflags", "+faststart", str(mp4)],
        check=True,
    )
    return {"start": start, "end": end, "render_seconds": secs, "container_seconds": time.time() - t_all, "mp4": mp4.read_bytes(), "log": log}


HERE = pathlib.Path(__file__).parent


@app.local_entrypoint()
def probe(samples: int = 96, scale: int = 100, frames: str = "1,150"):
    src = (HERE / "scene.py").read_text()
    r = still.remote(src, [int(f) for f in frames.split(",")], samples, scale)
    for x in r["results"]:
        (HERE / f"probe_f{x['frame']}.png").write_bytes(x["png"])
        print(f"frame {x['frame']}: {x['seconds']:.1f} s  {x['log']}")
    print(f"container seconds {r['container_seconds']:.0f}, about ${r['container_seconds'] * RATE_PER_S:.2f}")


@app.local_entrypoint()
def film(samples: int = 96, chunks: int = 12, frames: int = 240):
    worst = chunks * TIMEOUT_S * RATE_PER_S
    if worst > CAP_USD:
        raise SystemExit(f"refused: worst case ${worst:.2f} is over the ${CAP_USD:.0f} cap")
    src = (HERE / "scene.py").read_text()
    size = -(-frames // chunks)
    spans = [(s, min(s + size - 1, frames)) for s in range(1, frames + 1, size)]
    total_s = 0.0
    parts = []
    for r in chunk.starmap([(src, a, b, samples, 100) for a, b in spans]):
        p = HERE / f"chunk_{r['start']:04d}.mp4"
        p.write_bytes(r["mp4"])
        parts.append(p)
        total_s += r["container_seconds"]
        print(f"chunk {r['start']}-{r['end']}: render {r['render_seconds']:.0f} s, container {r['container_seconds']:.0f} s")
    (HERE / "chunks.txt").write_text("".join(f"file '{p.name}'\n" for p in sorted(parts)))
    print(f"total container seconds {total_s:.0f}, about ${total_s * RATE_PER_S:.2f} (GPU, CPU and memory at list price)")
