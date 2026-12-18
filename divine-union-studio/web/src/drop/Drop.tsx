// The drop page (M1 1.1): one screen, phone first. Lane chips, Add videos
// (uploads start at once, three at a time), a voice or text brief, toggles,
// Send. Send may come before the last file is safe: the Studio takes the
// order when everything is there. The screen stays on while anything uploads.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, api, setCsrf, type LaneInfo, type OrderView, type SendAnswer, type SessionView, type Toggles } from "../lib/api.ts";
import { LanePick, needsLaneTap } from "./LanePick.tsx";
import { startRecording, recordingType, type Recording } from "./recorder.ts";
import { Uploads, removeBrief, uploadBrief, type Item } from "./uploads.ts";
import { ScreenLock } from "./wake-lock.ts";

const GB = 1e9;
const MB = 1e6;

export function size(bytes: number): string {
  if (bytes >= GB) return `${(bytes / GB).toFixed(1)} GB`;
  if (bytes >= MB) return `${Math.round(bytes / MB)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Ring({ progress, status }: { progress: number; status: Item["status"] }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  const done = status === "safe" || status === "reused";
  return (
    <svg className={`ring ring-${status}`} viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
      <circle cx="20" cy="20" r={r} className="ring-track" />
      <circle cx="20" cy="20" r={r} className="ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - (done ? 1 : progress))} />
      {done && <path d="M13 20.5l4.5 4.5L27 15.5" className="ring-check" />}
    </svg>
  );
}

function statusLine(item: Item): string {
  switch (item.status) {
    case "hashing":
      return "Getting ready";
    case "uploading":
      return item.resumed ? `Picking up where it left off, ${Math.floor(item.progress * 100)}%` : `${Math.floor(item.progress * 100)}%`;
    case "paused":
      return "Paused. It carries on by itself";
    case "safe":
      return "Safe in the Studio";
    case "reused":
      return "Already in the Studio";
    case "failed":
      return item.error ?? "Didn't upload";
  }
}

type Voice =
  | { state: "idle" }
  | { state: "recording"; rec: Recording; since: number }
  | { state: "uploading"; url: string }
  | { state: "ready"; url: string | null; fileId: string | null }
  | { state: "failed"; url: string; blob: Blob; error: string };

export function Drop() {
  const [session, setSession] = useState<SessionView | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [lane, setLane] = useState<string>("");
  // A lane chip tapped, a lane in the link (/drop civics), or a draft's lane: a lane he chose.
  const [laneTapped, setLaneTapped] = useState(false);
  const [toggles, setToggles] = useState<Toggles>({ shorts: true, longform: false, rush: false });
  const touched = useRef(false);
  const [order, setOrder] = useState<OrderView | null>(null);
  const orderPromise = useRef<Promise<string> | null>(null);
  const [brief, setBrief] = useState("");
  const [voice, setVoice] = useState<Voice>({ state: "idle" });
  const [sendAsked, setSendAsked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const lock = useMemo(() => new ScreenLock(), []);
  const picker = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async (id?: string) => {
    const orderId = id ?? (orderPromise.current ? await orderPromise.current : null);
    if (!orderId) return;
    const { order: fresh } = await api<{ order: OrderView }>(`/api/orders/${orderId}`);
    setOrder(fresh);
  }, []);

  const uploads = useMemo(
    () =>
      new Uploads({
        orderId: () => ensureOrder(),
        onSafe: () => void refresh().catch(() => undefined),
      }),
    // One for the page's life: ensureOrder reads refs only.
    [],
  );
  const items = useSyncExternalStore(uploads.subscribe, uploads.snapshot);

  const laneRef = useRef(lane);
  const togglesRef = useRef(toggles);
  laneRef.current = lane;
  togglesRef.current = toggles;

  function ensureOrder(): Promise<string> {
    orderPromise.current ??= api<{ orderId: string; order: OrderView }>("/api/orders", {
      method: "POST",
      body: { lane: laneRef.current, toggles: togglesRef.current },
    }).then(
      (res) => {
        setOrder(res.order);
        return res.orderId;
      },
      (err: unknown) => {
        orderPromise.current = null;
        throw err;
      },
    );
    return orderPromise.current;
  }

  // The session: lanes, the last lane, and an open draft to continue.
  useEffect(() => {
    api<SessionView>("/api/session").then(
      (s) => {
        setCsrf(s.csrf);
        setSession(s);
        const asked = new URLSearchParams(location.search).get("lane");
        const named = s.lanes.some((l) => l.id === asked);
        const pick = s.draft?.lane ?? (named ? asked! : s.lastLane);
        setLane(pick);
        if (named) setLaneTapped(true);
        if (s.draft) {
          orderPromise.current = Promise.resolve(s.draft.id);
          setLaneTapped(true);
          setOrder(s.draft);
          setToggles(s.draft.toggles);
          setBrief(s.draft.briefText ?? "");
          setSendAsked(s.draft.sendRequested);
          if (s.draft.voiceBrief) setVoice({ state: "ready", url: null, fileId: s.draft.files.find((f) => f.role === "brief")?.id ?? null });
          touched.current = true;
        } else {
          setToggles(s.lanes.find((l) => l.id === pick)?.defaults ?? toggles);
        }
      },
      (err: unknown) => {
        if (err instanceof ApiError && err.status === 401) setSignedOut(true);
        else setProblem(err instanceof Error ? err.message : String(err));
      },
    );
    // Once, on load.
  }, []);

  const voiceBusy = voice.state === "uploading" || voice.state === "recording";
  const busy = items.some((i) => i.status === "hashing" || i.status === "uploading" || i.status === "paused") || voiceBusy;
  const submitted = order !== null && order.status !== "draft";

  // The screen stays on while anything uploads; leaving asks first.
  useEffect(() => {
    lock.set(busy);
    const warn = (e: BeforeUnloadEvent) => {
      if (busy) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, lock]);

  useEffect(() => {
    if (voice.state !== "recording") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [voice.state]);

  // While Send waits on the last file, look now and then (the voice brief finishes on the server too).
  useEffect(() => {
    if (!sendAsked || submitted) return;
    const t = setInterval(() => void refresh().catch(() => undefined), 5000);
    return () => clearInterval(t);
  }, [sendAsked, submitted, refresh]);

  const changeLane = (l: LaneInfo) => {
    setLaneTapped(true);
    setLane(l.id);
    const next = touched.current ? toggles : l.defaults;
    setToggles(next);
    if (order?.status === "draft") void api(`/api/orders/${order.id}`, { method: "PUT", body: { lane: l.id, toggles: next } }).then(() => refresh(order.id));
  };

  const flip = (k: keyof Toggles) => {
    touched.current = true;
    const next = { ...toggles, [k]: !toggles[k] };
    setToggles(next);
    if (order?.status === "draft") void api(`/api/orders/${order.id}`, { method: "PUT", body: { toggles: next } });
  };

  const onPick = (files: FileList | null) => {
    if (!files?.length) return;
    setProblem(null);
    void uploads.add([...files]).catch((err: unknown) => setProblem(err instanceof Error ? err.message : String(err)));
    if (picker.current) picker.current.value = "";
  };

  const saveBrief = async () => {
    if (!orderPromise.current && !brief.trim()) return;
    const id = await ensureOrder();
    await api(`/api/orders/${id}/brief`, { method: "POST", body: { text: brief } });
  };

  const startVoice = async () => {
    if (voice.state === "recording") return;
    try {
      const rec = await startRecording((blob) => void finishVoice(blob));
      setVoice({ state: "recording", rec, since: Date.now() });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "The microphone didn't start");
    }
  };

  const stopVoice = async () => {
    if (voice.state !== "recording") return;
    const blob = await voice.rec.stop();
    await finishVoice(blob);
  };

  const finishVoice = async (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    if (blob.size < 1000) {
      setVoice({ state: "idle" });
      return setProblem("That was too short. Hold the button while you talk.");
    }
    setVoice({ state: "uploading", url });
    try {
      const fileId = await uploadBrief(await ensureOrder(), blob);
      setVoice({ state: "ready", url, fileId });
      await refresh();
    } catch (err) {
      setVoice({ state: "failed", url, blob, error: err instanceof Error ? err.message : String(err) });
    }
  };

  const dropVoice = async () => {
    if (voice.state === "ready" && voice.fileId) await removeBrief(voice.fileId).catch(() => undefined);
    if ("url" in voice && voice.url) URL.revokeObjectURL(voice.url);
    setVoice({ state: "idle" });
    await refresh().catch(() => undefined);
  };

  const send = async () => {
    setProblem(null);
    try {
      await saveBrief();
      const id = await ensureOrder();
      const res = await api<SendAnswer>(`/api/orders/${id}/submit`, { method: "POST" });
      setOrder(res.order);
      setSendAsked(true);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
  };

  const startOver = async () => {
    if (!order || !confirm("Drop this order and its uploads?")) return;
    await api(`/api/orders/${order.id}`, { method: "DELETE" }).catch(() => undefined);
    location.replace(`/drop?lane=${lane}`);
  };

  if (signedOut) {
    return (
      <main className="page">
        <h1 className="display">The Drop</h1>
        <p className="card">Open this page from Telegram: send /drop to the bot and tap the link it sends.</p>
      </main>
    );
  }
  if (!session) {
    return (
      <main className="page">
        <h1 className="display">The Drop</h1>
        {problem ? <p className="card problem">{problem}</p> : <p className="mono faint">Loading</p>}
      </main>
    );
  }

  if (submitted) {
    return (
      <main className="page">
        <h1 className="display">All safe in the Studio</h1>
        <p className="card">
          Order {order.seq} is in: {plural(order.files.filter((f) => f.role === "source").length, "video")}. Telegram has the details; the plan comes there next.
        </p>
        <a className="btn btn-ghost" href={`/drop?lane=${order.lane}`}>
          Drop more
        </a>
      </main>
    );
  }

  // M12: a file the Studio refused (not readable video or audio), by its id, with why.
  const refused = new Map((order?.files ?? []).filter((f) => f.status === "refused").map((f) => [f.id, f.refusedReason ?? "It isn't readable video or audio"]));
  const refusedWhy = (item: Item): string | null => (item.fileId ? (refused.get(item.fileId) ?? null) : null);
  const live = items.filter((i) => i.status !== "failed" && !refusedWhy(i));
  const mine = new Set(items.map((i) => i.fileId));
  const missing = (order?.files ?? []).filter((f) => f.role === "source" && f.status === "uploading" && !mine.has(f.id));
  const kept = (order?.files ?? []).filter((f) => f.role === "source" && (f.status === "complete" || f.status === "reused") && !mine.has(f.id));
  const sources = live.length + kept.length + missing.length;
  const hasBrief = brief.trim().length > 0 || voice.state === "ready" || voice.state === "uploading";
  const waiting = items.filter((i) => i.status === "hashing" || i.status === "uploading" || i.status === "paused").length + missing.length;
  // QA M10: on the first order the default lane never picks itself; he taps one.
  const mustTap = needsLaneTap(session.firstOrder === true && !order?.sendRequested, laneTapped);
  const canSend = sources > 0 && hasBrief && !sendAsked && !mustTap;
  const recordable = recordingType() !== null;
  const seconds = voice.state === "recording" ? Math.floor((now - voice.since) / 1000) : 0;

  return (
    <main className="page">
      <header className="head">
        <h1 className="display">The Drop</h1>
        {order && <span className="mono faint">Order {order.seq}</span>}
      </header>

      {(busy || sendAsked) && (
        <p className="banner" role="status">
          {sendAsked
            ? `Sent. The Studio takes it as soon as ${plural(waiting, "more file")} ${waiting === 1 ? "is" : "are"} safe. Keep this open until it says All safe in the Studio.`
            : "Keep this open until it says All safe in the Studio."}
        </p>
      )}
      {problem && <p className="card problem">{problem}</p>}

      <LanePick lanes={session.lanes} lane={lane} ask={mustTap} disabled={sendAsked} onPick={changeLane} />

      <section aria-label="Videos" className="stack">
        <button type="button" className="btn btn-big" onClick={() => picker.current?.click()} disabled={sendAsked}>
          Add videos
        </button>
        <input ref={picker} type="file" accept="video/*" multiple hidden onChange={(e) => onPick(e.target.files)} />

        {missing.length > 0 && (
          <div className="card">
            <p className="mono label">Pick these again to finish them</p>
            <ul className="plain">
              {missing.map((f) => (
                <li key={f.id}>
                  {f.name}, {size(f.bytes)}
                </li>
              ))}
            </ul>
          </div>
        )}

        <ul className="files plain">
          {kept.map((f) => (
            <li key={f.id} className="file">
              <div className="thumb" />
              <div className="file-text">
                <span className="file-name">{f.name}</span>
                <span className="mono faint">
                  {size(f.bytes)} · {f.status === "reused" ? "Already in the Studio" : "Safe in the Studio"}
                </span>
              </div>
              <Ring progress={1} status={f.status === "reused" ? "reused" : "safe"} />
            </li>
          ))}
          {items.map((item) => (
            <li key={item.id} className={`file file-${refusedWhy(item) ? "failed" : item.status}`}>
              {item.thumb ? <video className="thumb" src={`${item.thumb}#t=0.1`} muted playsInline preload="metadata" /> : <div className="thumb" />}
              <div className="file-text">
                <span className="file-name">{item.name}</span>
                <span className="mono faint">
                  {size(item.size)} · {refusedWhy(item) ? `Left out: ${refusedWhy(item)}. The rest of the order goes on.` : statusLine(item)}
                </span>
                {item.status === "failed" && (
                  <button type="button" className="link" onClick={() => void uploads.retry(item.id)}>
                    Try again
                  </button>
                )}
              </div>
              <Ring progress={item.progress} status={item.status} />
              {!sendAsked && (
                <button type="button" className="x" aria-label={`Remove ${item.name}`} onClick={() => void uploads.remove(item.id)}>
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Brief" className="stack">
        <p className="mono label">The brief</p>
        {recordable && (voice.state === "idle" || voice.state === "recording") && (
          <button
            type="button"
            className={`btn btn-record ${voice.state === "recording" ? "on" : ""}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              void startVoice();
            }}
            onPointerUp={() => void stopVoice()}
            onPointerCancel={() => void stopVoice()}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !e.repeat) void startVoice();
            }}
            onKeyUp={(e) => {
              if (e.key === " " || e.key === "Enter") void stopVoice();
            }}
            onContextMenu={(e) => e.preventDefault()}
            disabled={sendAsked}
          >
            {voice.state === "recording" ? `Recording ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}. Let go to stop` : "Hold to record a voice note"}
          </button>
        )}
        {voice.state !== "idle" && voice.state !== "recording" && (
          <div className="card voice">
            {"url" in voice && voice.url && <audio controls src={voice.url} />}
            <span className="mono faint">
              {voice.state === "uploading" ? "Voice note uploading" : voice.state === "ready" ? "Voice note safe in the Studio" : voice.error}
            </span>
            {voice.state === "failed" && (
              <button type="button" className="link" onClick={() => void finishVoice(voice.blob)}>
                Try again
              </button>
            )}
            {!sendAsked && (
              <button type="button" className="link" onClick={() => void dropVoice()}>
                Delete
              </button>
            )}
          </div>
        )}
        <textarea
          className="brief"
          rows={4}
          maxLength={4000}
          placeholder="Or type it: what to make, for where, and anything to avoid."
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          onBlur={() => void saveBrief().catch(() => undefined)}
          disabled={sendAsked}
        />
      </section>

      <section aria-label="Options" className="chips">
        {(
          [
            ["shorts", "Shorts"],
            ["longform", "Long-form"],
            ["rush", "Rush"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="switch" aria-checked={toggles[k]} className={`chip ${toggles[k] ? "chip-on" : ""}`} onClick={() => flip(k)} disabled={sendAsked}>
            {label}
          </button>
        ))}
      </section>

      <button type="button" className="btn btn-send" onClick={() => void send()} disabled={!canSend}>
        {sendAsked ? "Sent" : "Send"}
      </button>
      {!sendAsked && mustTap && <p className="mono faint center">Tap the lane this order is for, then Send.</p>}
      {!sendAsked && !mustTap && sources > 0 && !hasBrief && <p className="mono faint center">Add a voice note or a line of text, then Send.</p>}
      {order && !sendAsked && (
        <button type="button" className="link center" onClick={() => void startOver()}>
          Start over
        </button>
      )}
    </main>
  );
}
