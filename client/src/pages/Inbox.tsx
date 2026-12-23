/*
 * Rye's private voice inbox. Unlocked by a sign-in link the locked page sends
 * to his own address (it sets an httpOnly cookie for 60 days). Lists
 * every voice quest, newest first, with each recording playable in place.
 * Not linked anywhere public, and it asks search engines to stay out.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Lock, Mail, Check, Headphones, RotateCcw } from "lucide-react";
import { JournalCard, JournalHead, JournalPage } from "@/components/journal/Journal";
import { characterById, type PathId } from "@/components/quest/questData";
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
  answers: Array<{ prompt: string; text?: string; transcript?: string; clip?: number }>;
  clips: Array<{ n: number; seconds: number }>;
  heard?: boolean;
  /** kept apart for thirty days because it looks like a robot's */
  held?: boolean;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const lengthOf = (m: Msg, clip: number) => fmt(m.clips.find((x) => x.n === clip)?.seconds ?? 0);

export default function Inbox() {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);
  /** the sign-in link: not asked for yet, on its way, opened too late, or the request never left */
  const [link, setLink] = useState<"none" | "sent" | "old" | "failed">("none");
  const [held, setHeld] = useState<Msg[]>([]);
  const [filter, setFilter] = useState<"all" | "new" | "held">("all");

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
      if (r.status === 401) return;
      if (!r.ok) throw new Error(String(r.status));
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

  useEffect(() => {
    if (!msgs) return;
    const id = window.location.hash.slice(1);
    if (id) window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }, [msgs]);

  const shown = useMemo(() => (filter === "held" ? held : (msgs ?? []).filter((m) => filter === "all" || !m.heard)), [msgs, held, filter]);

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
            <p className="text-lg">I couldn't open the inbox just now. Your messages are safe.</p>
            <button type="button" onClick={() => void load()} className="mpe-btn mpe-btn-ghost mt-4">
              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Try again
            </button>
          </div>
        )}

        {!locked && !failed && msgs === null && <p className="mpe-soft">Opening the inbox...</p>}

        {!locked && msgs && (
          <>
            <NarrationStudio />
            <div className="flex flex-wrap items-center gap-3 mt-6 mb-10">
              <p className="mpe-soft mr-2">
                {msgs.length} message{msgs.length === 1 ? "" : "s"} · {msgs.filter((m) => !m.heard).length} new
              </p>
              {(["all", "new", ...(held.length ? (["held"] as const) : [])] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className="narr-pick"
                >
                  {f === "all" ? "All" : f === "new" ? "New only" : `Held, maybe robots (${held.length})`}
                </button>
              ))}
            </div>

            {shown.length === 0 && <p className="mpe-soft">{filter === "new" && msgs.length > 0 ? "You've heard them all." : "Nothing here yet."}</p>}

            <div className="space-y-8">
              {shown.map((m) => {
                const ch = characterById(m.path);
                const total = m.clips.reduce((a, c) => a + c.seconds, 0);
                return (
                  <article key={m.id} id={m.id} className="mpe-card overflow-hidden scroll-mt-24">
                    <header className="flex flex-wrap gap-5 items-center p-6 border-b border-[color:var(--line)]">
                      <img src={ch.image} alt="" width={64} height={64} className="w-16 h-16 rounded-lg object-cover border-[1.5px] border-[color:var(--ink)]" />
                      <div className="flex-1 min-w-0">
                        <p className="mpe-mono text-[0.75rem]" style={{ color: ch.accent }}>
                          {ch.name} · {new Date(m.createdAt).toLocaleString()}
                          {!m.heard && <span className="ml-2" style={{ color: "#44702f" }}>● new</span>}
                        </p>
                        <h2 className="mpe-display text-2xl md:text-3xl truncate">{m.name}</h2>
                        <p className="mpe-soft text-sm mt-1 break-words">
                          {m.place ? `${m.place} · ` : ""}
                          {m.link && (
                            <a href={m.link} target="_blank" rel="noopener noreferrer" className="mpe-link mr-2">
                              {m.link}
                            </a>
                          )}
                          {m.clips.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Headphones className="w-3.5 h-3.5" /> {m.clips.length} · {fmt(total)}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <a href={`mailto:${m.email}?subject=${encodeURIComponent("Re: your message on multiplayer.earth")}`} className="mpe-btn mpe-btn-gold text-sm">
                          <Mail className="w-4 h-4" /> Reply
                        </a>
                        {!m.held && (
                          <button type="button" onClick={() => markHeard(m.id, !m.heard)} className="mpe-btn mpe-btn-ghost text-sm">
                            <Check className="w-4 h-4" /> {m.heard ? "Mark new" : "Mark heard"}
                          </button>
                        )}
                      </div>
                    </header>
                    <div className="p-6 space-y-6">
                      {m.answers.map((a, i) => (
                        <div key={i}>
                          <p className="mpe-serif-italic text-xl mb-2">{a.prompt}</p>
                          {a.clip !== undefined && (
                            <>
                              <audio
                                controls
                                preload="none"
                                src={`/api/inbox/clip/${m.id}/${a.clip}`}
                                className="w-full my-2"
                                aria-label={`Voice note, ${lengthOf(m, a.clip)}`}
                                onPlay={() => !m.heard && !m.held && markHeard(m.id, true)}
                              />
                              {/* some recordings carry no length of their own, and the player can't show it */}
                              <p className="mpe-soft text-sm mb-2">{lengthOf(m, a.clip)} long</p>
                            </>
                          )}
                          {a.transcript && <p className="mpe-soft leading-relaxed whitespace-pre-wrap">{a.transcript}</p>}
                          {a.text && <p className="leading-relaxed mt-2 whitespace-pre-wrap">{a.text}</p>}
                          {a.clip === undefined && !a.transcript && !a.text && <p className="mpe-faint text-sm">Skipped</p>}
                        </div>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </JournalCard>
    </JournalPage>
  );
}
