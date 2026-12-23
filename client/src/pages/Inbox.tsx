/*
 * Rye's private voice inbox. Unlocked by the signed "Listen in your inbox"
 * link in each message email (sets an httpOnly cookie for 60 days). Lists
 * every voice quest, newest first, with each recording playable in place.
 * Not linked anywhere public; robots.txt keeps it out of search.
 */

import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Inbox as InboxIcon, Lock, Mail, Check, Headphones } from "lucide-react";
import { characterById, type PathId } from "@/components/quest/questData";
import ScrollPainting from "@/components/ScrollPainting";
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
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function Inbox() {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [locked, setLocked] = useState(false);
  const [filter, setFilter] = useState<"all" | "new">("all");

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    fetch("/api/inbox", { credentials: "same-origin" })
      .then(async (r) => {
        if (r.status === 401) {
          setLocked(true);
          return;
        }
        const body = await r.json();
        setMsgs(body.messages ?? []);
      })
      .catch(() => setMsgs([]));
    return () => meta.remove();
  }, []);

  useEffect(() => {
    if (!msgs) return;
    const id = window.location.hash.slice(1);
    if (id) window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }, [msgs]);

  const shown = useMemo(() => (msgs ?? []).filter((m) => filter === "all" || !m.heard), [msgs, filter]);

  const markHeard = async (id: string, heard: boolean) => {
    setMsgs((list) => list?.map((m) => (m.id === id ? { ...m, heard } : m)) ?? null);
    await fetch(`/api/inbox/${id}/heard`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ heard }),
    }).catch(() => {});
  };

  return (
    <>
    <ScrollPainting painting="golden" />
    <div className="mpe min-h-screen">
      <section className="pt-28 pb-24">
        <div className="fj-page container !max-w-4xl">
          <p className="mpe-mono text-[0.75rem] mpe-gold mb-4 flex items-center gap-2">
            <InboxIcon className="w-4 h-4" /> Private
          </p>
          <h1 className="mpe-display text-5xl md:text-6xl mb-4">Voice inbox</h1>

          {locked && (
            <div className="mpe-card p-7 mt-8 flex gap-4 items-start">
              <Lock className="w-6 h-6 mpe-gold shrink-0 mt-1" />
              <div>
                <p className="text-lg">This inbox is locked.</p>
                <p className="mpe-soft mt-1 leading-relaxed">
                  Open the "Listen in your inbox" link from any voice message email. It unlocks this page on that device
                  for 60 days.
                </p>
                <Link href="/" className="mpe-link mt-4">
                  Back to the village
                </Link>
              </div>
            </div>
          )}

          {!locked && msgs === null && <p className="mpe-soft mt-8">Opening the inbox...</p>}

          {!locked && msgs && (
            <>
              <div className="mt-8">
                <NarrationStudio />
              </div>
              <div className="flex flex-wrap items-center gap-3 mt-6 mb-10">
                <p className="mpe-soft mr-2">
                  {msgs.length} message{msgs.length === 1 ? "" : "s"} · {msgs.filter((m) => !m.heard).length} new
                </p>
                {(["all", "new"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                    className={`mpe-chip mpe-mono ${filter === f ? "" : "opacity-60"}`}
                    style={{ color: "var(--gold)" }}
                  >
                    {f === "all" ? "All" : "New only"}
                  </button>
                ))}
              </div>

              {shown.length === 0 && <p className="mpe-soft">Nothing here yet.</p>}

              <div className="space-y-8">
                {shown.map((m) => {
                  const ch = characterById(m.path);
                  const total = m.clips.reduce((a, c) => a + c.seconds, 0);
                  return (
                    <article key={m.id} id={m.id} className="mpe-card overflow-hidden scroll-mt-24">
                      <header className="flex flex-wrap gap-5 items-center p-6 border-b border-[color:var(--line)]">
                        <img src={ch.image} alt="" className="w-16 h-16 rounded-2xl object-cover" />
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
                          <a href={`mailto:${m.email}?subject=${encodeURIComponent("Re: your message on multiplayer.earth")}`} className="mpe-btn mpe-btn-gold min-h-[42px] text-sm">
                            <Mail className="w-4 h-4" /> Reply
                          </a>
                          <button type="button" onClick={() => markHeard(m.id, !m.heard)} className="mpe-btn mpe-btn-ghost min-h-[42px] text-sm">
                            <Check className="w-4 h-4" /> {m.heard ? "Mark new" : "Mark heard"}
                          </button>
                        </div>
                      </header>
                      <div className="p-6 space-y-6">
                        {m.answers.map((a, i) => (
                          <div key={i}>
                            <p className="mpe-serif-italic text-xl mb-2">{a.prompt}</p>
                            {a.clip !== undefined && (
                              <audio
                                controls
                                preload="none"
                                src={`/api/inbox/clip/${m.id}/${a.clip}`}
                                className="w-full my-2"
                                onPlay={() => !m.heard && markHeard(m.id, true)}
                              />
                            )}
                            {a.transcript && <p className="mpe-soft leading-relaxed whitespace-pre-wrap">{a.transcript}</p>}
                            {a.text && <p className="leading-relaxed mt-2 whitespace-pre-wrap">{a.text}</p>}
                            {!a.clip && !a.transcript && !a.text && <p className="mpe-faint text-sm">Skipped</p>}
                          </div>
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
    </>
  );
}
