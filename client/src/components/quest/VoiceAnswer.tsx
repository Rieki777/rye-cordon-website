/*
 * One quest answer, by voice or in writing. Records with MediaRecorder,
 * draws live sound bars, and keeps a live transcript where the browser offers
 * speech recognition (Chrome, Edge, Safari). The visitor can fix the
 * transcript, play the recording back, record again, or type instead.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState } from "react";
import { Mic, Square, RotateCcw, Keyboard, Trash2 } from "lucide-react";

export interface AnswerValue {
  audio?: { blob: Blob; url: string; mime: string; seconds: number };
  transcript?: string;
  text?: string;
}

const MAX_SECONDS = 8 * 60;

type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: any) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: any) => void) | null;
  start: () => void;
  stop: () => void;
};

function speechCtor(): (new () => SpeechRec) | null {
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function pickMime() {
  const MR = (window as any).MediaRecorder;
  if (!MR) return "";
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"]) {
    if (MR.isTypeSupported?.(m)) return m;
  }
  return "";
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function VoiceAnswer({
  index,
  prompt,
  accent,
  value,
  onChange,
}: {
  index: number;
  prompt: string;
  accent: string;
  value: AnswerValue;
  onChange: (v: AnswerValue) => void;
}) {
  // "tap" on a touch screen, "click" with a mouse
  const [press] = useState(() => (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches ? "tap" : "click"));
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(40).fill(0.05));
  const [interim, setInterim] = useState("");
  const [typing, setTyping] = useState(Boolean(value.text));
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRef = useRef<SpeechRec | null>(null);
  const finalRef = useRef("");
  const rafRef = useRef(0);
  const timerRef = useRef(0);
  const startRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const canRecord = typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && !!(window as any).MediaRecorder;
  const canTranscribe = typeof window !== "undefined" && !!speechCtor();

  useEffect(() => () => cleanup(), []);

  function cleanup() {
    cancelAnimationFrame(rafRef.current);
    window.clearInterval(timerRef.current);
    try {
      speechRef.current?.stop();
    } catch {}
    speechRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }

  async function start() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      rec.onstop = () => {
        const type = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        const secs = Math.max(1, Math.round((Date.now() - startRef.current) / 1000));
        if (valueRef.current.audio?.url) URL.revokeObjectURL(valueRef.current.audio.url);
        const transcript = [valueRef.current.transcript, finalRef.current.trim()].filter(Boolean).join(" ").trim();
        onChange({ ...valueRef.current, audio: { blob, url: URL.createObjectURL(blob), mime: type, seconds: secs }, transcript: transcript || undefined });
        setInterim("");
        cleanup();
      };
      recRef.current = rec;
      rec.start(1000);
      startRef.current = Date.now();
      setSeconds(0);
      setRecording(true);

      // live level bars
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        const buf = new Uint8Array(an.fftSize);
        const tick = () => {
          an.getByteTimeDomainData(buf);
          let sum = 0;
          for (let k = 0; k < buf.length; k++) sum += ((buf[k] - 128) / 128) ** 2;
          const rms = Math.min(1, Math.sqrt(sum / buf.length) * 4);
          setLevels((l) => [...l.slice(1), Math.max(0.05, rms)]);
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      }

      timerRef.current = window.setInterval(() => {
        const s = (Date.now() - startRef.current) / 1000;
        setSeconds(s);
        if (s >= MAX_SECONDS) stop();
      }, 250);

      // live transcript
      finalRef.current = "";
      const SR = speechCtor();
      if (SR) {
        const sr = new SR();
        sr.lang = navigator.language || "en-US";
        sr.continuous = true;
        sr.interimResults = true;
        sr.onresult = (e: any) => {
          let inter = "";
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finalRef.current += `${r[0].transcript.trim()} `;
            else inter += r[0].transcript;
          }
          setInterim(inter);
        };
        sr.onerror = () => {};
        sr.onend = () => {
          // Chrome ends recognition after a pause; keep listening while recording
          if (recRef.current?.state === "recording" && speechRef.current === sr) {
            try {
              sr.start();
            } catch {}
          }
        };
        speechRef.current = sr;
        try {
          sr.start();
        } catch {}
      }
    } catch (e: any) {
      cleanup();
      setRecording(false);
      setError(
        e?.name === "NotAllowedError"
          ? "Your browser didn't let me use the mic. You can allow it in the address bar, or type your answer instead."
          : "I couldn't start the mic on this device. You can type your answer instead.",
      );
      setTyping(true);
    }
  }

  function stop() {
    setRecording(false);
    window.clearInterval(timerRef.current);
    const sr = speechRef.current;
    speechRef.current = null;
    try {
      sr?.stop();
    } catch {}
    // give the recognizer a beat to deliver its last words
    window.setTimeout(() => {
      if (recRef.current && recRef.current.state !== "inactive") recRef.current.stop();
    }, 350);
  }

  function discard() {
    if (value.audio?.url) URL.revokeObjectURL(value.audio.url);
    onChange({ ...value, audio: undefined, transcript: undefined });
  }

  const has = Boolean(value.audio);

  return (
    <div className="mpe-card p-6 md:p-8">
      <p className="mpe-mono text-[0.75rem] mb-3" style={{ color: accent }}>
        Quest {index + 1}
      </p>
      <h3 className="mpe-display text-2xl md:text-3xl leading-snug mb-6">{prompt}</h3>

      {canRecord && !has && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <button
            type="button"
            onClick={recording ? stop : start}
            aria-label={recording ? "Stop recording" : "Start recording your answer"}
            className="relative shrink-0 w-24 h-24 rounded-full grid place-items-center transition-transform active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
            style={{ background: recording ? "#44702f" : accent, color: "#f8f2e3", outlineColor: accent, boxShadow: "4px 5px 0 var(--tan)" }}
          >
            {recording && <span className="absolute inset-0 rounded-full animate-ping opacity-30" style={{ background: "#44702f" }} />}
            {recording ? <Square className="w-8 h-8 relative" /> : <Mic className="w-9 h-9 relative" />}
          </button>
          <div className="flex-1 min-w-0">
            {recording ? (
              <>
                <div className="flex items-end gap-[3px] h-12 mb-2" aria-hidden="true">
                  {levels.map((l, i) => (
                    <span key={i} className="flex-1 rounded-full" style={{ height: `${Math.round(l * 100)}%`, background: accent, opacity: 0.4 + l * 0.6 }} />
                  ))}
                </div>
                <p className="mpe-mono text-[0.75rem] mpe-soft" aria-live="polite">
                  Recording · {fmt(seconds)} · {press} the square when you're done
                </p>
                {canTranscribe && (finalRef.current || interim) && (
                  <p className="mt-3 mpe-soft text-[0.95rem] leading-relaxed line-clamp-3">
                    {finalRef.current}
                    <span className="mpe-faint">{interim}</span>
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-lg leading-relaxed">{press === "tap" ? "Tap" : "Click"} the mic and talk it out with me.</p>
                <p className="mpe-faint text-sm mt-1">
                  Up to {MAX_SECONDS / 60} minutes.{canTranscribe ? " I'll see a live transcript too." : ""}
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {has && value.audio && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <audio controls src={value.audio.url} className="w-full sm:w-auto sm:flex-1 min-w-0" />
            <span className="mpe-mono text-[0.75rem] mpe-soft">{fmt(value.audio.seconds)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { discard(); setTimeout(start, 0); }} className="mpe-btn mpe-btn-ghost min-h-[42px] text-sm">
              <RotateCcw className="w-4 h-4" /> Record again
            </button>
            <button type="button" onClick={discard} className="mpe-btn mpe-btn-ghost min-h-[42px] text-sm">
              <Trash2 className="w-4 h-4" /> Remove
            </button>
          </div>
          <label className="block">
            <span className="mpe-mono text-[0.75rem] mpe-soft">
              {value.transcript ? "Transcript (fix anything I misheard)" : "Transcript (optional, add a few words if you like)"}
            </span>
            <textarea
              value={value.transcript ?? ""}
              onChange={(e) => onChange({ ...value, transcript: e.target.value })}
              rows={value.transcript ? 4 : 2}
              className="mt-2 w-full rounded-md bg-[#fffdf6] border-[1.5px] border-[color:var(--ink)] p-3 text-[0.98rem] leading-relaxed focus:outline-none focus:border-[color:var(--gold)]"
            />
          </label>
        </div>
      )}

      {error && (
        <p className="mt-4 text-[0.95rem]" style={{ color: "#44702f" }} role="alert">
          {error}
        </p>
      )}

      <div className="mt-5">
        {!typing ? (
          <button type="button" onClick={() => setTyping(true)} className="mpe-link text-sm min-h-[44px]">
            <Keyboard className="w-4 h-4" /> {canRecord ? "Rather type? Write it instead" : "Write your answer"}
          </button>
        ) : (
          <label className="block">
            <span className="mpe-mono text-[0.75rem] mpe-soft">Written answer</span>
            <textarea
              autoFocus={!value.text}
              value={value.text ?? ""}
              onChange={(e) => onChange({ ...value, text: e.target.value })}
              rows={4}
              placeholder="Write as much or as little as you like."
              className="mt-2 w-full rounded-md bg-[#fffdf6] border-[1.5px] border-[color:var(--ink)] p-3 text-[0.98rem] leading-relaxed focus:outline-none focus:border-[color:var(--gold)]"
            />
          </label>
        )}
      </div>
    </div>
  );
}
