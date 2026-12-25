/*
 * One question, answered out loud or in writing: both are open at once, so
 * nobody has to ask for the keyboard. Records with MediaRecorder, draws live
 * sound bars, and keeps a live transcript where the browser offers speech
 * recognition (Chrome, Edge, Safari). You can fix the transcript, play the
 * recording back, record again, or take a removal back.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Lock, Mic, RotateCcw, Square, Trash2, Undo2 } from "lucide-react";
import Player from "./Player";
import { LIMITS, setRecordingNow, type AnswerValue } from "./draft";

const MAX_SECONDS = 8 * 60;
const BARS = 36;

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SoundWindow = Window & {
  SpeechRecognition?: new () => SpeechRec;
  webkitSpeechRecognition?: new () => SpeechRec;
  webkitAudioContext?: typeof AudioContext;
  MediaRecorder?: typeof MediaRecorder;
};
const win = () => window as unknown as SoundWindow;
const speechCtor = () => win().SpeechRecognition ?? win().webkitSpeechRecognition ?? null;

/** this browser can record a voice note */
export const canRecord = () => typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && !!win().MediaRecorder;
/** this browser writes along while you talk (most send the sound to their maker to do it) */
export const canTranscribe = () => typeof window !== "undefined" && !!speechCtor();

function pickMime() {
  const MR = win().MediaRecorder;
  if (!MR) return "";
  // mp4 first: every phone and mail app plays it, and the recording reaches me by email too
  return ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"].find((m) => MR.isTypeSupported?.(m)) ?? "";
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** the same length for a voice that reads the page out: "1 minute 5 seconds" */
const spoken = (s: number) => {
  const part = (n: number, unit: string) => (n ? `${n} ${unit}${n === 1 ? "" : "s"}` : "");
  return `${part(Math.floor(s / 60), "minute")} ${part(Math.floor(s % 60), "second")}`.trim();
};

/* one microphone: starting a new answer finishes the one before, and so does moving on to the next step */
let running: { finish: () => Promise<void> } | null = null;
/** how many times a microphone was asked for: when two wait for the browser's yes, the last one pressed gets it */
let asked = 0;
/** stop a recording that is still running and wait until it is kept */
export const finishRecording = () => running?.finish() ?? Promise.resolve();

type Phase = "idle" | "waiting" | "recording";

export default function VoiceAnswer({
  id,
  prompt,
  value,
  onChange,
  along,
  privacy,
  children,
}: {
  id: string;
  prompt: string;
  value: AnswerValue;
  onChange: (change: (a: AnswerValue) => AnswerValue) => void;
  /** write the words down while they talk, where the browser can */
  along: boolean;
  /** where a recording goes: under the first microphone on the page */
  privacy?: string;
  children?: ReactNode;
}) {
  // "tap" on a touch screen, "click" with a mouse
  const [press] = useState(() => (window.matchMedia("(pointer: coarse)").matches ? "Tap" : "Click"));
  const [canTalk] = useState(canRecord);
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [heard, setHeard] = useState({ final: "", interim: "" });
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<AnswerValue | null>(null);

  const alive = useRef(true);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const speech = useRef<SpeechRec | null>(null);
  const words = useRef({ final: "", interim: "" });
  const raf = useRef(0);
  const timer = useRef(0);
  const audioCtx = useRef<AudioContext | null>(null);
  const bars = useRef<HTMLDivElement>(null);
  const micButton = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLDivElement>(null);
  /** where the keyboard goes once the round button has turned into a player, or back */
  const focusNext = useRef<"player" | "mic" | null>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const ticked = useRef(along); // as it is once the microphone is on, however long the browser asked
  ticked.current = along;

  const has = Boolean(value.audio);

  function stopWriting() {
    const sr = speech.current;
    speech.current = null;
    try {
      sr?.stop();
    } catch {
      /* it had already stopped */
    }
  }

  function hush() {
    cancelAnimationFrame(raf.current);
    window.clearInterval(timer.current);
    stopWriting();
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
  }

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      // leaving in the middle of a sentence keeps what was said: the recorder hands it over once it stops
      if (rec.current && rec.current.state !== "inactive") rec.current.stop();
      else hush();
    };
  }, []);

  useEffect(() => {
    const to = focusNext.current;
    if (!to || (to === "player" && phase !== "idle")) return; // the player only comes back once the recording is over
    focusNext.current = null;
    (to === "player" ? player.current : micButton.current)?.focus();
  }, [has, phase]);

  // unticked in the middle of a sentence: the browser stops listening at once, and the recording goes on
  useEffect(() => {
    if (!along) stopWriting();
  }, [along]);

  async function start() {
    if (phase !== "idle") return;
    if (has) focusNext.current = "mic"; // "Record again" goes away with the player it sits in
    setError(null);
    setRemoved(null);
    setPhase("waiting");
    await finishRecording();
    const mine = ++asked;
    let live: MediaStream;
    try {
      live = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      if (!alive.current) return;
      return noMic(
        (e as DOMException | null)?.name === "NotAllowedError"
          ? "Your browser didn't let me use the mic. You can allow it in the address bar, or write to me below instead."
          : undefined,
      );
    }
    // you moved on while the browser was asking, or pressed another question's microphone: this one goes straight back off
    if (!alive.current || mine !== asked) {
      live.getTracks().forEach((t) => t.stop());
      if (alive.current) setPhase("idle");
      return;
    }
    stream.current = live;
    const mime = pickMime();
    const chunks: Blob[] = [];
    let r: MediaRecorder;
    try {
      // plenty for a voice, and small enough to leave a phone on a slow line
      r = new MediaRecorder(live, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 64000 });
    } catch {
      hush();
      return noMic();
    }
    const began = Date.now();
    let kept: () => void = () => {};
    const done = new Promise<void>((resolve) => (kept = resolve));
    r.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    r.onstop = () => {
      const type = r.mimeType || mime || "audio/webm";
      const blob = new Blob(chunks, { type });
      const said = `${words.current.final} ${words.current.interim}`.trim();
      if (blob.size) {
        // read off the clock, which runs on while a lid is closed or a phone sleeps: never longer than a recording can be
        const length = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - began) / 1000)));
        const audio = { blob, url: URL.createObjectURL(blob), mime: type, seconds: length };
        // a new take replaces the old one and its words; words without a recording are kept and added to
        change.current((a) => ({
          ...a,
          audio,
          lost: undefined,
          transcript: ((a.audio ? said : [a.transcript, said].filter(Boolean).join(" ").trim()) || undefined)?.slice(0, LIMITS.transcript),
        }));
      }
      hush();
      rec.current = null;
      running = null;
      setRecordingNow(false);
      if (alive.current) {
        setPhase("idle");
        setHeard({ final: "", interim: "" });
        if (!blob.size) setError("I didn't get any sound that time. Try once more, or write to me below.");
      }
      kept();
    };
    const finish = () => {
      window.clearInterval(timer.current);
      stopWriting();
      // give the recognizer a beat to deliver its last words
      window.setTimeout(() => {
        if (r.state !== "inactive") r.stop();
      }, 350);
      return done;
    };
    words.current = { final: "", interim: "" };
    rec.current = r;
    running = { finish };
    r.start(1000);
    setRecordingNow(true);
    setSeconds(0);
    setPhase("recording");
    timer.current = window.setInterval(() => {
      const s = (Date.now() - began) / 1000;
      setSeconds(s);
      // out of time: the focus follows only from the button that is about to go, never out of a field someone is writing in
      if (s >= MAX_SECONDS) stop(document.activeElement === micButton.current);
    }, 250);
    drawBars(live);
    if (ticked.current) writeAlong(() => r.state === "recording");
  }

  /** it didn't start: back to where you were, with the earlier recording if there is one */
  function noMic(why = "I couldn't start the mic on this device. You can write to me below instead.") {
    focusNext.current = has ? "player" : null;
    setPhase("idle");
    setError(why);
  }

  /** live sound bars, drawn straight onto the page: no re-render, transforms only */
  function drawBars(live: MediaStream) {
    const Ctx = window.AudioContext ?? win().webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    audioCtx.current = ctx;
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    ctx.createMediaStreamSource(live).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const levels: number[] = Array(BARS).fill(0.06);
    let last = 0;
    const tick = (now: number) => {
      raf.current = requestAnimationFrame(tick);
      if (now - last < 55) return;
      last = now;
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const b of buf) sum += ((b - 128) / 128) ** 2;
      levels.push(Math.max(0.06, Math.min(1, Math.sqrt(sum / buf.length) * 4)));
      levels.shift();
      const spans = bars.current?.children;
      if (spans) for (let i = 0; i < spans.length; i++) (spans[i] as HTMLElement).style.transform = `scaleY(${levels[i].toFixed(2)})`;
    };
    raf.current = requestAnimationFrame(tick);
  }

  function writeAlong(on: () => boolean) {
    const SR = speechCtor();
    if (!SR) return;
    const sr = new SR();
    sr.lang = navigator.language || "en-US";
    sr.continuous = true;
    sr.interimResults = true;
    sr.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) words.current.final += `${r[0].transcript.trim()} `;
        else interim += r[0].transcript;
      }
      words.current.interim = interim;
      if (alive.current) setHeard({ ...words.current });
    };
    sr.onerror = () => {};
    sr.onend = () => {
      // Chrome ends recognition after a pause; keep listening while recording
      if (!on() || speech.current !== sr) return;
      try {
        sr.start();
      } catch {
        /* it is starting already */
      }
    };
    speech.current = sr;
    try {
      sr.start();
    } catch {
      /* no transcript this time; the recording goes on */
    }
  }

  function stop(follow = true) {
    if (follow) focusNext.current = "player";
    void running?.finish();
  }

  function remove() {
    setRemoved({ audio: value.audio, transcript: value.transcript });
    focusNext.current = "mic";
    onChange((a) => ({ ...a, audio: undefined, transcript: undefined }));
  }

  function undo() {
    const { audio, transcript } = removed ?? {};
    if (!audio) return;
    setRemoved(null);
    focusNext.current = "player";
    onChange((a) => ({ ...a, audio: { ...audio, url: URL.createObjectURL(audio.blob) }, transcript }));
  }

  const left = MAX_SECONDS - seconds;
  // read out by a screen reader. Nothing at the start: it would be heard in the recording, and the button's new name says it.
  const status =
    phase === "recording"
      ? left <= 60
        ? "One minute left."
        : ""
      : phase === "waiting"
        ? ""
        : has
          ? `Recorded, ${spoken(value.audio?.seconds ?? 0)}. You can play it back or record again.`
          : removed
            ? "Recording removed."
            : "";
  const room = LIMITS.text - (value.text?.length ?? 0);

  return (
    <div className="ct-q" id={id} role="group" aria-labelledby={`${id}-ask`}>
      <h2 className="ct-q-ask" id={`${id}-ask`}>
        {prompt}
      </h2>

      {canTalk && (
        <p className="sr-only" role="status">
          {status}
        </p>
      )}

      {canTalk && (phase !== "idle" || !has) && (
        <div className={`ct-mic is-${phase}`}>
          <button
            ref={micButton}
            type="button"
            onClick={phase === "recording" ? () => stop() : start}
            // never "disabled": that would throw a keyboard's focus off the page while the browser asks
            aria-disabled={phase === "waiting" || undefined}
            aria-describedby={privacy ? `${id}-privacy` : undefined}
            aria-label={phase === "recording" ? "Stop recording" : "Record your answer"}
            className="ct-mic-btn"
          >
            {phase === "recording" ? <Square className="w-6 h-6" fill="currentColor" aria-hidden="true" /> : <Mic className="w-7 h-7" aria-hidden="true" />}
          </button>
          <div className="ct-mic-words">
            {phase === "recording" ? (
              <>
                <div className="ct-bars" ref={bars} aria-hidden="true">
                  {Array.from({ length: BARS }, (_, i) => (
                    <span key={i} />
                  ))}
                </div>
                {/* one run of text: a browser that is translating the page keeps up with it that way */}
                <p className="ct-mic-note" aria-hidden="true">
                  {`${clock(seconds)} · ${left <= 60 ? `${Math.max(0, Math.ceil(left))} seconds left` : `${press.toLowerCase()} the square when you're done`}`}
                </p>
              </>
            ) : phase === "waiting" ? (
              <>
                <p className="ct-mic-line">Say yes to the microphone</p>
                <p className="ct-mic-note">Your browser is asking. Then start talking.</p>
              </>
            ) : (
              <>
                <p className="ct-mic-line">{`${press} and talk to me`}</p>
                <p className="ct-mic-note">{`Up to ${MAX_SECONDS / 60} minutes`}</p>
              </>
            )}
          </div>
          {phase === "recording" && (heard.final || heard.interim) && (
            <p className="ct-heard">
              <b>{heard.final}</b>
              <span>{heard.interim}</span>
            </p>
          )}
        </div>
      )}

      {removed && !has && phase === "idle" && (
        <p className="ct-note">
          I took that recording off.{" "}
          <button type="button" className="ct-linkbtn" onClick={undo}>
            <Undo2 className="w-4 h-4" aria-hidden="true" />
            Bring it back
          </button>
        </p>
      )}

      {value.lost && !has && phase === "idle" && (
        <p className="ct-note">
          The page was reloaded, and a recording can't come through that. Everything you wrote is still here. Tell me again when you're ready.
        </p>
      )}

      {has && value.audio && phase === "idle" && (
        <div className="ct-take" ref={player} tabIndex={-1} role="group" aria-label={`Your recording, ${clock(value.audio.seconds)}`}>
          <Player key={value.audio.url} url={value.audio.url} length={clock(value.audio.seconds)} />
          <div className="ct-take-do">
            <button type="button" onClick={start} className="ct-linkbtn">
              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Record again
            </button>
            <button type="button" onClick={remove} className="ct-linkbtn">
              <Trash2 className="w-4 h-4" aria-hidden="true" /> Remove
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="ct-err" role="alert">
          {error}
        </p>
      )}

      {privacy && canTalk && (
        <p className="ct-fine" id={`${id}-privacy`}>
          <Lock className="w-4 h-4" aria-hidden="true" />
          <span>{privacy}</span>
        </p>
      )}
      {canTalk && children}

      {value.transcript !== undefined && phase === "idle" && (
        <label className="ct-field">
          <span className="ct-label">What I heard (fix anything I got wrong)</span>
          <textarea
            className="ct-input"
            value={value.transcript ?? ""}
            maxLength={LIMITS.transcript}
            onChange={(e) => {
              const transcript = e.target.value;
              onChange((a) => ({ ...a, transcript }));
            }}
            rows={4}
          />
          {value.transcript && <span className="ct-hint">I listen to the recording too. This follows your device's language.</span>}
        </label>
      )}

      <label className="ct-field">
        <span className="ct-label">{has ? "Anything to add in writing (optional)" : canTalk ? "Or write it here" : "Write it here"}</span>
        <textarea
          className="ct-input"
          value={value.text ?? ""}
          maxLength={LIMITS.text}
          onChange={(e) => {
            const text = e.target.value;
            onChange((a) => ({ ...a, text }));
          }}
          rows={has ? 2 : 3}
        />
        {room < 500 && <span className="ct-hint">{room > 0 ? `${room} letters left` : "That's as long as one answer can be. Put the rest in another one, or email it to me."}</span>}
      </label>
    </div>
  );
}
