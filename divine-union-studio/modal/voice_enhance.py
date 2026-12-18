"""Tier D voice rescue (WP 1.3): Resemble Enhance on a Modal L4.

Deployed once with `pnpm modal:deploy` (which runs `modal deploy` with
MODAL_TOKEN_ID and MODAL_TOKEN_SECRET from the environment). The Studio calls
it through shared/providers/adapters/modal.ts:

    POST https://<workspace>--voice-enhance.modal.run/submit  {"fn": "enhance", "input": {"audio_url": ...}}
    GET  https://<workspace>--voice-enhance.modal.run/result/<call_id>
         202 {"state": "running"} | 200 FLAC bytes with x-gpu-seconds | 200 {"state": "failed", "error": ...}
    GET  https://<workspace>--voice-enhance.modal.run/health

The endpoint requires Modal's proxy auth (Modal-Key and Modal-Secret headers;
the adapter sends MODAL_PROXY_TOKEN_ID and MODAL_PROXY_TOKEN_SECRET).

Safety (review): the model weights are baked into the image at build time,
so a call never downloads code or weights; the function fetches only https
links on R2's presigned hosts, streamed with a size cap; and the result
reports the GPU seconds it used, which the Studio's ledger settles on.

Resemble Enhance is generative: it can change a voice. Every tier D result is
a taste item Rye hears as a before and after, and it only runs on windows
tiers B and C could not save.

NOT YET DEPLOYED OR RUN: written without a Modal account (no paid calls from
the build). The first deploy is the test; check /health, then one window.
"""

import io
import time
from urllib.parse import urlparse

import modal

APP_NAME = "voice-enhance"
app = modal.App(APP_NAME)

# Only presigned R2 links are fetched.
ALLOWED_HOST_SUFFIX = ".r2.cloudflarestorage.com"
# At most this much audio per call, and this many bytes: windows are minutes, not hours.
MAX_SECONDS = 600
MAX_BYTES = 200 * 1024 * 1024


def _bake_weights():
    """Runs at image build: loads the enhancer once so its weights are in the image."""
    import torch
    from resemble_enhance.enhancer.inference import enhance as resemble

    resemble(torch.zeros(44100), 44100, "cpu", nfe=1, solver="midpoint", lambd=0.5, tau=0.5)


gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("torch==2.1.1", "torchaudio==2.1.1", "resemble-enhance==0.0.1", "requests==2.32.3")
    .run_function(_bake_weights)
)
web_image = modal.Image.debian_slim(python_version="3.11").pip_install("fastapi[standard]==0.115.6")


def _fetch(url: str) -> bytes:
    """An https link on R2, streamed, refused past MAX_BYTES."""
    import requests

    u = urlparse(url)
    if u.scheme != "https" or not (u.hostname or "").endswith(ALLOWED_HOST_SUFFIX):
        raise ValueError("input links must be https on R2")
    with requests.get(url, timeout=120, stream=True, allow_redirects=False) as res:
        res.raise_for_status()
        declared = int(res.headers.get("content-length") or 0)
        if declared > MAX_BYTES:
            raise ValueError("input over the size cap")
        buf = io.BytesIO()
        for chunk in res.iter_content(chunk_size=1 << 20):
            buf.write(chunk)
            if buf.tell() > MAX_BYTES:
                raise ValueError("input over the size cap")
        return buf.getvalue()


@app.function(gpu="L4", image=gpu_image, timeout=900)
def enhance(audio_url: str) -> dict:
    """Runs Resemble Enhance on the window; returns FLAC bytes and the GPU seconds used."""
    started = time.monotonic()
    import torch
    import torchaudio
    from resemble_enhance.enhancer.inference import enhance as resemble

    wav, sr = torchaudio.load(io.BytesIO(_fetch(audio_url)))
    if wav.shape[1] / sr > MAX_SECONDS:
        raise ValueError(f"window over {MAX_SECONDS} s")
    mono = wav.mean(dim=0)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    out, out_sr = resemble(mono, sr, device, nfe=64, solver="midpoint", lambd=0.5, tau=0.5)
    buf = io.BytesIO()
    torchaudio.save(buf, out.unsqueeze(0).cpu(), out_sr, format="flac")
    return {"audio": buf.getvalue(), "gpu_seconds": round(time.monotonic() - started, 2)}


FUNCTIONS = {"enhance": enhance}


@app.function(image=web_image)
@modal.asgi_app(label=APP_NAME, requires_proxy_auth=True)
def web():
    from fastapi import FastAPI, HTTPException
    from fastapi.responses import JSONResponse, Response

    api = FastAPI()

    @api.get("/health")
    def health():
        return {"ok": True, "app": APP_NAME, "time": int(time.time())}

    @api.post("/submit")
    def submit(body: dict):
        fn = FUNCTIONS.get(str(body.get("fn", "")))
        if fn is None:
            raise HTTPException(status_code=400, detail="unknown function")
        args = dict(body.get("input") or {})
        url = str(args.get("audio_url", ""))
        u = urlparse(url)
        if u.scheme != "https" or not (u.hostname or "").endswith(ALLOWED_HOST_SUFFIX):
            raise HTTPException(status_code=400, detail="input links must be https on R2")
        call = fn.spawn(**args)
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
        return Response(content=out["audio"], media_type="audio/flac", headers={"x-gpu-seconds": str(out["gpu_seconds"])})

    return api
