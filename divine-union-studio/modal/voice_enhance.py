"""Tier D voice rescue (WP 1.3): Resemble Enhance on a Modal L4.

Deployed once with `pnpm modal:deploy` (which runs `modal deploy` with
MODAL_TOKEN_ID and MODAL_TOKEN_SECRET from the environment). The Studio calls
it through shared/providers/adapters/modal.ts:

    POST https://<workspace>--voice-enhance.modal.run/submit  {"fn": "enhance", "input": {"audio_url": ...}}
    GET  https://<workspace>--voice-enhance.modal.run/result/<call_id>
    GET  https://<workspace>--voice-enhance.modal.run/health

The endpoint requires Modal's proxy auth (Modal-Key and Modal-Secret headers;
the adapter sends MODAL_PROXY_TOKEN_ID and MODAL_PROXY_TOKEN_SECRET).

Resemble Enhance is generative: it can change a voice. Every tier D result is
a taste item Rye hears as a before and after, and it only runs on windows
tiers B and C could not save.

NOT YET DEPLOYED OR RUN: written without a Modal account (no paid calls from
the build). The first deploy is the test; check /health, then one window.
"""

import io
import time

import modal

APP_NAME = "voice-enhance"
app = modal.App(APP_NAME)

gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("torch==2.1.1", "torchaudio==2.1.1", "resemble-enhance==0.0.1", "requests==2.32.3")
)
web_image = modal.Image.debian_slim(python_version="3.11").pip_install("fastapi[standard]==0.115.6")

# At most this much audio per call: windows are minutes, not hours.
MAX_SECONDS = 600


@app.function(gpu="L4", image=gpu_image, timeout=900)
def enhance(audio_url: str) -> bytes:
    """Downloads the window, runs Resemble Enhance, returns 44.1 kHz FLAC bytes."""
    import requests
    import torch
    import torchaudio
    from resemble_enhance.enhancer.inference import enhance as resemble

    res = requests.get(audio_url, timeout=120)
    res.raise_for_status()
    wav, sr = torchaudio.load(io.BytesIO(res.content))
    if wav.shape[1] / sr > MAX_SECONDS:
        raise ValueError(f"window over {MAX_SECONDS} s")
    mono = wav.mean(dim=0)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    out, out_sr = resemble(mono, sr, device, nfe=64, solver="midpoint", lambd=0.5, tau=0.5)
    buf = io.BytesIO()
    torchaudio.save(buf, out.unsqueeze(0).cpu(), out_sr, format="flac")
    return buf.getvalue()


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
        call = fn.spawn(**dict(body.get("input") or {}))
        return {"call_id": call.object_id}

    @api.get("/result/{call_id}")
    def result(call_id: str):
        call = modal.FunctionCall.from_id(call_id)
        try:
            data = call.get(timeout=0)
        except TimeoutError:
            return JSONResponse({"state": "running"}, status_code=202)
        except Exception as err:  # the function raised: the job failed
            return JSONResponse({"state": "failed", "error": str(err)[:300]}, status_code=200)
        return Response(content=data, media_type="audio/flac")

    return api
