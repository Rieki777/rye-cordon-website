/*
 * Rye's narration studio, folded away at the top of his private inbox. For
 * each character card: record 5 to 45 seconds in the browser, listen back,
 * publish it to the card, or take it down. Visitors hear it from the "hear me"
 * button on the card.
 */

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Mic, Square, Upload, Trash2, RotateCcw } from "lucide-react";
import { characters } from "@/components/quest/questData";
import { loadVoices, type Voices } from "./useVoices";

const MIN_S = 5;
const MAX_S = 45;

function pickMime() {
  const MR = (window as unknown as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
  if (!MR) return "";
  for (const m of ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"]) {
    if (MR.isTypeSupported?.(m)) return m;
  }
  return "";
}

const blobToBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

type Take = { blob: Blob; url: string; mime: string; seconds: number };

function Station({ id, name, calling, live, onSaved }: { id: string; name: string; calling: string; live?: Voices[string]; onSaved: () => void }) {
  const [rec, setRec] = useState(false);
  const [asking, setAsking] = useState(false);
  const [secs, setSecs] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const t0 = useRef(0);
  const timer = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearInterval(timer.current);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stop = () => {
    clearInterval(timer.current);
    if (recRef.current?.state === "recording") recRef.current.stop();
  };

  const start = async () => {
    if (asking || rec) return;
    setMsg(null);
    setAsking(true);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      // the page was left while the browser was asking: the microphone goes straight back off
      if (!alive.current) return s.getTracks().forEach((t) => t.stop());
      stream.current = s;
      const mime = pickMime();
      const r = new MediaRecorder(s, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : { audioBitsPerSecond: 64000 });
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        const type = r.mimeType || mime || "audio/webm";
        const blob = new Blob(chunks.current, { type });
        const seconds = Math.min(MAX_S, (Date.now() - t0.current) / 1000);
        if (take) URL.revokeObjectURL(take.url);
        setTake({ blob, url: URL.createObjectURL(blob), mime: type, seconds });
        setRec(false);
        s.getTracks().forEach((t) => t.stop());
        if (seconds < MIN_S) setMsg(`That one was under ${MIN_S} seconds. Give it a little more.`);
      };
      recRef.current = r;
      r.start(500);
      t0.current = Date.now();
      setSecs(0);
      setRec(true);
      timer.current = window.setInterval(() => {
        const e = (Date.now() - t0.current) / 1000;
        setSecs(e);
        if (e >= MAX_S) stop();
      }, 200);
    } catch {
      setMsg("The browser couldn't reach a microphone. Check the mic permission for this site.");
    } finally {
      setAsking(false);
    }
  };

  const publish = async () => {
    if (!take || take.seconds < MIN_S) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/voices/${id}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mime: take.mime, base64: await blobToBase64(take.blob), seconds: Math.max(3, take.seconds) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Couldn't publish it.");
      setMsg("Live on the card.");
      URL.revokeObjectURL(take.url);
      setTake(null);
      onSaved();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const takeDown = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/voices/${id}`, { method: "DELETE", credentials: "same-origin" });
      if (!res.ok) throw new Error();
      setMsg("Taken down.");
      onSaved();
    } catch {
      setMsg("Couldn't take it down. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="narr">
      <div className="narr-head">
        <div>
          <p className="mpe-hand text-lg leading-none m-0">{id === "couple" ? "us as" : "me as"}</p>
          <p className="mpe-display text-2xl leading-tight m-0">{name}</p>
          <p className="mpe-soft text-sm m-0">{calling}</p>
        </div>
        <span className="mpe-chip mpe-mono text-[0.75rem]">{live ? `live · ${Math.round(live.seconds)}s` : "no voice yet"}</span>
      </div>

      {live && !take && (
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <audio controls preload="none" src={live.url} className="narr-audio" />
          <button type="button" className="mpe-btn mpe-btn-ghost !py-2 text-sm" onClick={takeDown} disabled={busy}>
            <Trash2 className="w-4 h-4" /> Take it down
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 mt-3">
        {rec ? (
          <button type="button" className="mpe-btn mpe-btn-gold !py-2 text-sm" onClick={stop}>
            <Square className="w-4 h-4" fill="currentColor" /> Stop · {Math.floor(secs)}s of {MAX_S}
          </button>
        ) : (
          <button type="button" className="mpe-btn mpe-btn-gold !py-2 text-sm" onClick={start} disabled={busy || asking}>
            {take ? <RotateCcw className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {asking ? "Say yes to the mic" : take ? "Record again" : live ? "Record a new one" : "Record"}
          </button>
        )}
        {rec && (
          <span className="narr-meter" aria-hidden="true">
            <span style={{ width: `${Math.min(100, (secs / MAX_S) * 100)}%` }} />
          </span>
        )}
      </div>

      {take && !rec && (
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <audio controls src={take.url} className="narr-audio" />
          <button type="button" className="mpe-btn mpe-btn-gold !py-2 text-sm" onClick={publish} disabled={busy || take.seconds < MIN_S}>
            <Upload className="w-4 h-4" /> {busy ? "Publishing..." : "Publish to the card"}
          </button>
        </div>
      )}
      {msg && (
        <p className="text-sm mt-2 mb-0" role="status">
          {msg}
        </p>
      )}
    </li>
  );
}

export default function NarrationStudio() {
  const [voices, setVoices] = useState<Voices>({});
  const refresh = (fresh = false) => loadVoices(fresh).then(setVoices);
  useEffect(() => {
    void refresh(true);
  }, []);
  return (
    <details className="narr-studio">
      <summary>
        <h2 className="mpe-display">Narrate your characters</h2>
        <span>
          {characters.filter((c) => voices[c.id]).length} of {characters.length} live
        </span>
        <ChevronDown className="w-5 h-5" aria-hidden="true" />
      </summary>
      <p className="mpe-soft leading-relaxed mb-4">
        Record {MIN_S} to {MAX_S} seconds for each card in "Choose the character you want me to be". Visitors tap "hear me" on the
        card. Talk to one person, the way you would by the fire.
      </p>
      <ul className="grid gap-4">
        {characters.map((c) => (
          <Station key={c.id} id={c.id} name={c.name} calling={c.calling} live={voices[c.id]} onSaved={() => void refresh(true)} />
        ))}
      </ul>
    </details>
  );
}
