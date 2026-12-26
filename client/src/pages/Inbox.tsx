/*
 * Rye's private voice inbox. Unlocked by a sign-in link the locked page sends
 * to his own address (it sets an httpOnly cookie for 60 days). Lists
 * every voice quest, newest first, with each recording playable in place.
 * Not linked anywhere public, and it asks search engines to stay out.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { Lock, Mail, Check, Headphones, RotateCcw, Trash2 } from "lucide-react";
import { JournalCard, JournalHead, JournalPage } from "@/components/journal/Journal";
import { characters, smallImage, type PathId } from "@/components/quest/questData";
import LetterList from "@/components/voice/LetterList";
import NarrationStudio from "@/components/voice/NarrationStudio";
import "@/styles/contact.css";

interface Msg {
  id: string;
  createdAt: string;
  path: PathId;
  pathLabel: string;
  name: string;
  email: string;
  place?: string;
  link?: string;
  /** what they wrote where a link goes, when it isn't one */
  linkWords?: string;
  answers: Array<{ prompt: string; text?: string; transcript?: string; clip?: number }>;
  clips: Array<{ n: number; seconds: number }>;
  heard?: boolean;
  /** the email about it went out */
  emailed?: boolean;
  /** kept apart for thirty days because it looks like a robot's */
  held?: boolean;
}

/** the message an email's button asked for, while this device signs in: the sign-in link may open in a tab of its own */
const WANTED = "mpe-inbox-wanted";
function remember(id: string | null): string | null {
  try {
    const was = localStorage.getItem(WANTED);
    if (id) localStorage.setItem(WANTED, id);
    else localStorage.removeItem(WANTED);
    return was;
  } catch {
    return null; // storage blocked: the inbox opens at its top
  }
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** "Dec 20, 9:15 AM", with the year once it's another one */
const when = (iso: string) => {
  const d = new Date(iso);
  const old = d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(old ? { year: "numeric" as const } : {}) });
};

function Message({ m, onHeard, onDelete }: { m: Msg; onHeard: (heard: boolean) => void; onDelete: () => Promise<boolean> }) {
  const c = characters.find((x) => x.id === m.path);
  /** deleting takes two presses: the second one is offered here */
  const [sure, setSure] = useState<"no" | "asked" | "going" | "failed">("no");
  const bin = useRef<HTMLButtonElement>(null);
  const total = m.clips.reduce((a, x) => a + x.seconds, 0);
  return (
    <article id={m.id} className="ib-msg" style={{ ["--c" as string]: c?.accent ?? "#2f5236" }}>
      <header className="ib-head">
        {c && <img src={smallImage(c)} alt="" width={64} height={64} loading="lazy" decoding="async" />}
        <div>
          <h2 className="mpe-display">{m.name}</h2>
          <p className="ib-when">
            {!m.heard && !m.held && <b>new</b>}
            {c?.name ?? m.pathLabel} · {when(m.createdAt)}
          </p>
        </div>
        <div className="ib-do">
          <a href={`mailto:${m.email}?subject=${encodeURIComponent("Re: your message on multiplayer.earth")}`} className="mpe-btn mpe-btn-gold">
            <Mail className="w-4 h-4" aria-hidden="true" /> Reply
          </a>
          {!m.held && (
            <button type="button" onClick={() => onHeard(!m.heard)} className="mpe-btn mpe-btn-ghost">
              <Check className="w-4 h-4" aria-hidden="true" /> {m.heard ? "Mark new" : "Mark heard"}
            </button>
          )}
          <button ref={bin} type="button" onClick={() => setSure(sure === "no" ? "asked" : "no")} aria-expanded={sure !== "no"} className="mpe-btn mpe-btn-ghost" aria-label={`Delete the message from ${m.name}`}>
            <Trash2 className="w-4 h-4" aria-hidden="true" /> Delete
          </button>
        </div>
      </header>
      {sure !== "no" && (
        <div className="ib-sure">
          <p role="status">
            {sure === "failed"
              ? "That didn't work, and the message is still here. Try again in a moment."
              : "This deletes the words and the recordings for good. The email about it stays in your own mail until you delete it there."}
          </p>
          <div>
            <button
              type="button"
              disabled={sure === "going"}
              onClick={async () => {
                setSure("going");
                if (!(await onDelete())) setSure("failed");
              }}
              className="mpe-btn mpe-btn-gold"
            >
              {sure === "going" ? "Deleting" : "Delete it for good"}
            </button>
            <button
              type="button"
              onClick={() => {
                setSure("no");
                bin.current?.focus();
              }}
              className="mpe-btn mpe-btn-ghost"
            >
              Keep it
            </button>
          </div>
        </div>
      )}
      <p className="ib-from">
        <span>{m.email}</span>
        {m.place && <span>{m.place}</span>}
        {m.link && (
          <a href={m.link} target="_blank" rel="noopener noreferrer">
            {m.link.replace(/^https?:\/\//, "")}
          </a>
        )}
        {m.linkWords && <span>{m.linkWords}</span>}
        {m.clips.length > 0 && (
          <span>
            <Headphones className="w-4 h-4" aria-hidden="true" /> {m.clips.length === 1 ? "1 voice note" : `${m.clips.length} voice notes`}, {fmt(total)}
          </span>
        )}
      </p>
      {!m.emailed && !m.held && <p className="ib-unsent">No email went out about this one, so it's only here.</p>}
      {m.answers.map((a, i) => {
        const length = fmt(m.clips.find((x) => x.n === a.clip)?.seconds ?? 0);
        return (
          <div key={i} className="ib-said">
            <h3>{a.prompt}</h3>
            {a.clip !== undefined && (
              <>
                <audio controls preload="none" src={`/api/inbox/clip/${m.id}/${a.clip}`} aria-label={`Voice note, ${length}`} onPlay={() => !m.heard && !m.held && onHeard(true)} />
                {/* some recordings carry no length of their own, and the player can't show it */}
                <p className="ib-length">{length} long</p>
              </>
            )}
            {a.transcript && (
              <p>
                <b>Transcript</b>
                {a.transcript}
              </p>
            )}
            {a.text && <p>{a.text}</p>}
            {a.clip === undefined && !a.transcript && !a.text && <p className="mpe-soft">Skipped</p>}
          </div>
        );
      })}
    </article>
  );
}

export default function Inbox() {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);
  /** the sign-in link: not asked for yet, on its way, opened too late, or the request never left */
  const [link, setLink] = useState<"none" | "sent" | "old" | "failed">("none");
  const [held, setHeld] = useState<Msg[]>([]);
  const [filter, setFilter] = useState<"all" | "new" | "held">("all");
  /** the ones that were new when "New only" was chosen: a message being listened to stays where it is */
  const [fresh, setFresh] = useState<string[]>([]);

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  /** Hand in the key a sign-in link carries after its "#", if there is one, then read the messages. */
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const key = window.location.hash.match(/^#key=(.+)$/)?.[1];
      if (key) {
        // out of the address at once, so it never stays in the history
        window.history.replaceState(null, "", "/inbox");
        const r = await fetch("/api/inbox/enter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ key: decodeURIComponent(key) }),
        });
        if (r.status === 401) setLink("old");
        else if (!r.ok) throw new Error(String(r.status));
      }
      const r = await fetch("/api/inbox", { credentials: "same-origin" });
      setLocked(r.status === 401);
      const asked = window.location.hash.slice(1);
      if (r.status === 401) {
        if (asked) remember(asked);
        return;
      }
      if (!r.ok) throw new Error(String(r.status));
      const wanted = remember(null);
      if (wanted && !asked) window.history.replaceState(null, "", `/inbox#${wanted}`);
      const body = (await r.json()) as { messages?: Msg[]; held?: Msg[] };
      setMsgs(body.messages ?? []);
      setHeld(body.held ?? []);
    } catch {
      setFailed(true); // an inbox that can't be read must never look like an empty one
    }
  }, []);
  useEffect(() => {
    void load();
    // a sign-in link opened in this same tab only changes what is after the "#"
    const onHash = () => window.location.hash.startsWith("#key=") && void load();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [load]);

  // it goes to Rye's own address, whoever presses this, and the page says the same thing to everyone
  const askForLink = () => {
    setLink("sent");
    fetch("/api/inbox/link", { method: "POST", credentials: "same-origin" })
      .then((r) => r.ok || setLink("failed"))
      .catch(() => setLink("failed"));
  };

  // the message the email's button names, once: marking another one as heard must not slide the page back to it
  const landed = useRef(false);
  useEffect(() => {
    if (!msgs || landed.current) return;
    landed.current = true;
    const id = window.location.hash.slice(1);
    if (id) window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }, [msgs]);

  const shown = useMemo(() => (filter === "held" ? held : (msgs ?? []).filter((m) => filter === "all" || !m.heard || fresh.includes(m.id))), [msgs, held, filter, fresh]);

  const markHeard = async (id: string, heard: boolean) => {
    const mark = (v: boolean) => setMsgs((list) => list?.map((m) => (m.id === id ? { ...m, heard: v } : m)) ?? null);
    mark(heard);
    const saved = await fetch(`/api/inbox/${id}/heard`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ heard }),
    })
      .then((r) => r.ok)
      .catch(() => false);
    if (!saved) mark(!heard); // it didn't stick, so the mark goes back to the truth
  };

  const count = useRef<HTMLParagraphElement>(null);
  const remove = async (id: string) => {
    const gone = await fetch(`/api/inbox/${id}`, { method: "DELETE", credentials: "same-origin" })
      .then((r) => r.ok || r.status === 404) // not there any more: deleted already, on another device
      .catch(() => false);
    if (gone) {
      const without = (list: Msg[]) => list.filter((m) => m.id !== id);
      setMsgs((list) => (list ? without(list) : null));
      setHeld(without);
      count.current?.focus(); // the button that was pressed is gone with its message
    }
    return gone;
  };

  return (
    <JournalPage className="inbox">
      <JournalHead eyebrow="Private" title="Voice inbox" />
      <JournalCard width={980} aria-label="Messages">
        {locked && (
          <div className="flex gap-4 items-start">
            <Lock className="w-6 h-6 mpe-gold shrink-0 mt-1" aria-hidden="true" />
            <div>
              <p className="text-lg">This inbox is locked.</p>
              <p className="mpe-soft mt-1 leading-relaxed" role="status">
                {link === "sent"
                  ? "If this is your inbox, a sign-in link is on its way to your email. It works once, within a day."
                  : link === "old"
                    ? "That link has run out, or it was used before. Send yourself a new one."
                    : link === "failed"
                      ? "That didn't go through. Check your connection and try again."
                      : "Send yourself a sign-in link. It unlocks this page on this device for 60 days."}
              </p>
              {link !== "sent" && (
                <button type="button" onClick={askForLink} className="mpe-btn mpe-btn-gold mt-4">
                  <Mail className="w-4 h-4" aria-hidden="true" /> Email me a sign-in link
                </button>
              )}
              <br />
              <Link href="/" className="mpe-link mpe-link-solo mt-4">
                Back to the trail
              </Link>
            </div>
          </div>
        )}

        {failed && (
          <div role="alert">
            <p className="text-lg">I couldn't open the inbox just now. Try again in a moment.</p>
            <button type="button" onClick={() => void load()} className="mpe-btn mpe-btn-ghost mt-4">
              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Try again
            </button>
          </div>
        )}

        {!locked && !failed && msgs === null && <p className="mpe-soft">Opening the inbox...</p>}

        {!locked && msgs && (
          <>
            <NarrationStudio />
            <div className="ib-bar">
              <p ref={count} tabIndex={-1}>
                {msgs.length} message{msgs.length === 1 ? "" : "s"} · {msgs.filter((m) => !m.heard).length} new
              </p>
              {(["all", "new", ...(held.length ? (["held"] as const) : [])] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => {
                    setFilter(f);
                    setFresh(msgs.filter((m) => !m.heard).map((m) => m.id));
                  }}
                  className="narr-pick"
                >
                  {f === "all" ? "All" : f === "new" ? "New only" : `Held, maybe robots (${held.length})`}
                </button>
              ))}
            </div>

            {shown.length === 0 && <p className="mpe-soft">{filter === "new" && msgs.length > 0 ? "You've heard them all." : "Nothing here yet."}</p>}

            <div className="ib-list">
              {shown.map((m) => (
                <Message key={m.id} m={m} onHeard={(heard) => markHeard(m.id, heard)} onDelete={() => remove(m.id)} />
              ))}
            </div>
          </>
        )}
      </JournalCard>
      {!locked && msgs && (
        <JournalCard width={980} title="Your letters">
          <LetterList />
        </JournalCard>
      )}
    </JournalPage>
  );
}
