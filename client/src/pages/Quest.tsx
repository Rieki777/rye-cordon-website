/*
 * /contact as a character select. A visitor chooses who they are in the game
 * (each with big art), fills a short character sheet, answers two or three
 * quests by voice (or writing), and sends it all to Rye. Voice notes land in
 * Rye's email and his private /inbox. Rye's voice. No em-dashes.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ClipboardList, Languages, Leaf, MessageCircle, Mic, Send, Sun } from "lucide-react";
import { characters, characterById, type PathId } from "@/components/quest/questData";
import { GAMES, ROLES } from "@/data/roles";
import VoiceAnswer, { type AnswerValue } from "@/components/quest/VoiceAnswer";
import { focusNew } from "@/lib/focusNew";
import QuickBookingForm from "@/components/quest/QuickBookingForm";
import { EMPTY_QUICK, quickAnswers, type QuickBooking } from "@/components/quest/quickBooking";
import { Eyebrow } from "@/components/games/GameSections";
import ScrollPainting from "@/components/ScrollPainting";

type Step = "choose" | "sheet" | "quests" | "review" | "sent";

const blobToBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function CharacterCard({ id, onPick }: { id: PathId; onPick: (id: PathId) => void }) {
  const c = characterById(id);
  return (
    <article
      className={`group mpe-card overflow-hidden flex flex-col hover:-translate-y-1.5 ${c.featured ? "md:col-span-2 md:flex-row" : ""}`}
      style={{ boxShadow: `0 30px 80px -55px ${c.accent}` }}
    >
      <div className={`relative overflow-hidden ${c.featured ? "md:w-[55%] aspect-[16/10] md:aspect-auto" : "aspect-[16/11]"}`}>
        <img
          src={c.image}
          alt={c.imageAlt}
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-[1.4s] ease-out group-hover:scale-105"
        />

        <div className="absolute top-4 left-4 flex flex-wrap gap-2">
          {c.tags.map((t) => (
            <span key={t} className="mpe-chip mpe-mono" style={{ color: c.accent }}>
              {t}
            </span>
          ))}
        </div>
      </div>
      <div className={`p-6 md:p-7 flex flex-col flex-1 ${c.featured ? "md:justify-center md:p-10" : ""}`}>
        <p className="mpe-mono text-[0.75rem] mb-2" style={{ color: c.accent }}>
          {c.calling}
        </p>
        <p className="mpe-hand text-2xl leading-none -mb-1">me as</p>
        <h2 className={`mpe-display [overflow-wrap:anywhere] ${c.featured ? "text-4xl lg:text-5xl" : "text-3xl"} mb-3`}>{c.name}</h2>
        <p className="mpe-soft leading-relaxed flex-1">{c.blurb}</p>
        {c.links && (
          <div className="flex flex-wrap gap-x-4 gap-y-2 mt-4 text-sm">
            {c.links.map((l) => (
              <a key={l.href} href={l.href} {...(l.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="mpe-link">
                {l.label} <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => onPick(c.id)}
          className="mpe-btn mt-6 self-start"
          style={{ background: c.accent, color: "#f8f2e3", boxShadow: "4px 5px 0 var(--tan)" }}
        >
          Play with me as {c.name.replace(/^The /, "the ")}
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </article>
  );
}

function Steps({ step, questsLabel = "Voice quests" }: { step: Step; questsLabel?: string }) {
  const order: Step[] = ["sheet", "quests", "review"];
  const labels = { sheet: "About you", quests: questsLabel, review: "Send" } as const;
  const at = order.indexOf(step);
  return (
    <ol className="flex flex-wrap items-center gap-2 mb-10" aria-label="Progress">
      {order.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          <span
            className="mpe-chip mpe-mono"
            style={{ color: i <= at ? "var(--gold)" : "var(--ink-faint)" }}
            aria-current={i === at ? "step" : undefined}
          >
            {i < at ? <Check className="w-3 h-3" /> : <span className="mpe-dot" />}
            {labels[s as keyof typeof labels]}
          </span>
          {i < order.length - 1 && <span className="w-6 h-px bg-[color:var(--line)]" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

export default function Quest() {
  const reduce = useReducedMotion();
  const [step, setStep] = useState<Step>("choose");
  const [path, setPath] = useState<PathId | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [place, setPlace] = useState("");
  const [link, setLink] = useState("");
  const [company, setCompany] = useState(""); // honeypot
  const [answers, setAnswers] = useState<AnswerValue[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the Storyteller can book with a quick form instead of voice notes
  const [mode, setMode] = useState<"quick" | "voice">("quick");
  const [quick, setQuick] = useState<QuickBooking>(EMPTY_QUICK);
  const [sentQuick, setSentQuick] = useState(false);
  // only a stored, real message gets Rye's WhatsApp and Signal links back from the server
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [signal, setSignal] = useState<string | null>(null);
  const openedAt = useRef(performance.now());
  // each character keeps what was said to them, so a look at another one loses nothing
  const said = useRef<Partial<Record<PathId, typeof answers>>>({});
  const topRef = useRef<HTMLDivElement>(null);

  const c = path ? characterById(path) : null;
  const isStage = c?.id === "stage";
  const quickMode = isStage && mode === "quick";
  const answered = answers.filter((a) => a.audio || a.text?.trim() || a.transcript?.trim()).length;
  const voiceSecs = answers.reduce((s, a) => s + (a.audio?.seconds ?? 0), 0);

  useEffect(() => {
    if (step === "choose") return;
    topRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    // move focus to the new step's heading
    focusNew("[data-step-title]");
  }, [step, reduce]);

  const pick = (id: PathId) => {
    if (path) said.current[path] = answers;
    setPath(id);
    setAnswers(said.current[id] ?? characterById(id).prompts.map(() => ({})));
    setStep("sheet");
  };

  // arriving from a waypoint (/contact?path=crew) starts on that character
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const want = q.get("path");
    if (want && characters.some((ch) => ch.id === want)) {
      pick(want as PathId);
      // arriving with a role from the expedition, or a note from the trail's score card
      const role = ROLES.find((r) => r.id === q.get("role"));
      const note = (q.get("note") ?? "").slice(0, 600);
      const first = role ? `I'd like to take the ${role.title} role in ${GAMES[role.game].name}.` : note;
      if (first) setAnswers(characterById(want as PathId).prompts.map((_, i) => (i === 0 ? { text: first } : {})));
      if (first && want === "stage") setQuick((q) => ({ ...q, notes: first }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const takingRole = useMemo(() => {
    if (typeof window === "undefined") return undefined;
    return ROLES.find((r) => r.id === new URLSearchParams(window.location.search).get("role"));
  }, []);

  const [sheetTried, setSheetTried] = useState(false);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const sheetValid = name.trim().length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function send(viaQuick = false) {
    if (!c) return;
    setSending(true);
    setError(null);
    try {
      const payload = {
        path: c.id,
        name: name.trim(),
        email: email.trim(),
        place: place.trim() || undefined,
        link: link.trim() || undefined,
        company,
        openMs: Math.round(performance.now() - openedAt.current),
        answers: viaQuick
          ? quickAnswers(quick)
          : await Promise.all(
          c.prompts.map(async (prompt, i) => {
            const a = answers[i] ?? {};
            return {
              prompt,
              text: a.text?.trim() || undefined,
              transcript: a.transcript?.trim() || undefined,
              audio: a.audio
                ? { mime: a.audio.mime, base64: await blobToBase64(a.audio.blob), seconds: a.audio.seconds }
                : undefined,
            };
          }),
        ),
      };
      const res = await fetch("/api/quest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) throw new Error(body.error || "Something went wrong. Please try again.");
      const safe = (u: unknown) => (typeof u === "string" && u.startsWith("https://") ? u : null);
      setWhatsapp(safe(body.whatsapp));
      setSignal(safe(body.signal));
      setSentQuick(viaQuick);
      setStep("sent");
    } catch (e: any) {
      setError(e?.message || "Something went wrong. Please try again, or email rieki@pm.me.");
    } finally {
      setSending(false);
    }
  }

  const fade = reduce
    ? {}
    : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -12 }, transition: { duration: 0.45 } };

  return (
    <>
    <ScrollPainting painting="cascadia" />
    <div className="mpe min-h-screen">
      <div ref={topRef} className="scroll-mt-24" />
      <AnimatePresence mode="wait">
        {step === "choose" && (
          <motion.div key="choose" {...fade}>
            <section className="relative pt-28 pb-10 md:pt-32 md:pb-12">
              <div className="fj-page container fj-ruled">
                <span className="fj-tape -top-3 left-10 -rotate-3" aria-hidden="true" />
                <Eyebrow>Waypoint VI · start a conversation</Eyebrow>
                <h1 className="mpe-display text-5xl sm:text-7xl md:text-8xl max-w-4xl">
                  Choose the character you want <span className="mpe-gold-text">me to be</span>.
                </h1>
                <p className="mpe-soft text-lg md:text-xl leading-relaxed mt-6 max-w-2xl">
                  Every card is a version of me you can co-create with: on your stage, in your village, beside you, on the
                  crew, or something we invent together. Pick the one you want to play with, then talk it out with me. I
                  listen to every voice note myself, and so much more comes through in a voice than in a form.
                </p>
                <div className="mt-8 max-w-2xl rounded-md border-[1.5px] border-dashed border-[color:var(--ink)] bg-[#fbf3dc] p-5 flex gap-4 items-start">
                  <Sun className="w-6 h-6 mpe-gold shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong className="text-[color:var(--ink)]">Best played outside.</strong>{" "}
                    <span className="mpe-soft">
                      Take your phone somewhere beautiful, look at something alive, and just talk to me like a friend. You
                      can always type instead.
                    </span>
                  </p>
                </div>
              </div>
            </section>
            <section className="pb-28">
              <div className="container grid md:grid-cols-2 gap-6 md:gap-7">
                {characters.map((ch) => (
                  <CharacterCard key={ch.id} id={ch.id} onPick={pick} />
                ))}
              </div>
            </section>
          </motion.div>
        )}

        {step !== "choose" && c && (
          <motion.section key="journey" {...fade} className="pt-28 md:pt-32 pb-28">
            <div className="container grid lg:grid-cols-[380px_1fr] gap-10 lg:gap-14 items-start">
              {/* the chosen character */}
              <aside className="lg:sticky lg:top-24">
                <div className="mpe-card overflow-hidden">
                  <div className="relative aspect-[16/10] lg:aspect-[4/5]">
                    <img src={c.image} alt={c.imageAlt} className="absolute inset-0 w-full h-full object-cover" />
                    <div className="absolute inset-x-3 bottom-3 p-5 bg-[color:var(--paper)] border-[1.5px] border-[color:var(--ink)] rounded-md">
                      <p className="mpe-mono text-[0.75rem] mb-1" style={{ color: c.accent }}>
                        You're playing with me as
                      </p>
                      <p className="mpe-display text-3xl">{c.name}</p>
                      <p className="mpe-soft text-sm mt-1">{c.calling}</p>
                      {takingRole && (
                        <p className="mpe-chip mpe-mono text-[0.75rem] mt-2 inline-flex" style={{ color: "var(--teal)" }}>
                          Taking: {takingRole.title}
                        </p>
                      )}
                    </div>
                  </div>
                  {step !== "sent" && (
                    <button type="button" onClick={() => setStep("choose")} className="mpe-link text-sm m-5">
                      <ArrowLeft className="w-4 h-4" /> Choose a different version of me
                    </button>
                  )}
                </div>
              </aside>

              <div className="min-w-0 fj-page !w-full !mx-0">
                {step !== "sent" && <Steps step={step} questsLabel={quickMode ? "Your event" : "Voice quests"} />}

                {step === "sheet" && (
                  <form
                    noValidate
                    className="max-w-xl"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (sheetValid) {
                        setSheetTried(false);
                        setStep("quests");
                        return;
                      }
                      setSheetTried(true);
                      document.getElementById(name.trim() ? "q-email" : "q-name")?.focus();
                    }}
                  >
                    <h2 data-step-title tabIndex={-1} className="mpe-display text-4xl md:text-5xl mb-3 outline-none">About you</h2>
                    <p className="mpe-soft text-lg mb-8">So I know who's speaking and how to reach you.</p>
                    <div className="space-y-5">
                      {[
                        { id: "q-name", label: "Your name", value: name, set: setName, type: "text", req: true, auto: "name" },
                        { id: "q-email", label: "Your email", value: email, set: setEmail, type: "email", req: true, auto: "email" },
                        { id: "q-place", label: "Where in the world are you? (optional)", value: place, set: setPlace, type: "text", req: false, auto: "address-level2" },
                        { id: "q-link", label: "A link about you or your project (optional)", value: link, set: setLink, type: "text", req: false, auto: "url" },
                      ].map((f) => (
                        <label key={f.id} htmlFor={f.id} className="block">
                          <span className="mpe-mono text-[0.8rem] mpe-soft">{f.label}</span>
                          <input
                            id={f.id}
                            type={f.type}
                            required={f.req}
                            autoComplete={f.auto}
                            inputMode={f.auto === "url" ? "url" : undefined}
                            aria-invalid={sheetTried && ((f.id === "q-name" && !name.trim()) || (f.id === "q-email" && !emailOk)) ? true : undefined}
                            aria-describedby={f.id === "q-email" ? "q-email-msg" : f.id === "q-name" ? "q-name-msg" : undefined}
                            value={f.value}
                            onChange={(e) => f.set(e.target.value)}
                            className="mt-2 w-full h-12 rounded-md bg-[#fffdf6] border-[1.5px] border-[color:var(--ink)] px-4 text-[1rem] focus:outline-none focus:border-[color:var(--gold)]"
                          />
                          {f.id === "q-email" && (email.includes("@") || sheetTried) && !emailOk && (
                            <span id="q-email-msg" className="block text-sm mt-1.5" style={{ color: "#8a3b1e" }}>
                              Add the full email, like name@gmail.com
                            </span>
                          )}
                          {f.id === "q-name" && sheetTried && !name.trim() && (
                            <span id="q-name-msg" className="block text-sm mt-1.5" style={{ color: "#8a3b1e" }}>
                              Add your name, so I know who's speaking
                            </span>
                          )}
                        </label>
                      ))}
                      <label className="hidden" aria-hidden="true">
                        Company
                        <input tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
                      </label>
                    </div>
                    <button type="submit" className="mpe-btn mpe-btn-gold mt-8">
                      {isStage ? (
                        <>
                          <ArrowRight className="w-4 h-4" /> On to your event
                        </>
                      ) : (
                        <>
                          <Mic className="w-4 h-4" /> On to the voice quests
                        </>
                      )}
                    </button>
                  </form>
                )}

                {step === "quests" && (
                  <div>
                    {isStage ? (
                      <>
                        <h2 data-step-title tabIndex={-1} className="mpe-display text-4xl md:text-5xl mb-3 outline-none">
                          Tell me about your event
                        </h2>
                        <p className="mpe-soft text-lg mb-6 max-w-2xl">
                          Pick whichever is easier for you. Most organizers use the quick form between meetings.
                        </p>
                        <fieldset className="qb-choice mb-8">
                          <legend className="sr-only">How would you like to tell me about your event?</legend>
                          {(
                            [
                              { v: "quick", icon: ClipboardList, t: "Quick form", d: "About two minutes. Event, date, city, audience." },
                              { v: "voice", icon: Mic, t: "Talk it out by voice", d: "Three short prompts. Speak or type, your call." },
                            ] as const
                          ).map((o) => (
                            <label key={o.v} className="qb-opt">
                              <input
                                type="radio"
                                name="qb-mode"
                                value={o.v}
                                checked={mode === o.v}
                                onChange={() => {
                                  setMode(o.v);
                                  setError(null);
                                }}
                              />
                              <o.icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                              <span>
                                <span className="qb-opt-title">{o.t}</span>
                                <span className="qb-opt-desc">{o.d}</span>
                              </span>
                            </label>
                          ))}
                        </fieldset>
                      </>
                    ) : (
                      <h2 data-step-title tabIndex={-1} className="mpe-display text-4xl md:text-5xl mb-3 outline-none">Talk it out with me</h2>
                    )}
                    {quickMode ? (
                      <QuickBookingForm
                        value={quick}
                        onChange={setQuick}
                        onSend={() => send(true)}
                        onBack={() => setStep("sheet")}
                        sending={sending}
                        error={error}
                      />
                    ) : (
                    <>
                    <p className="mpe-soft text-lg mb-4 max-w-2xl">
                      Answer one, two or all of them. Speak the way you would to a friend on a walk. Nothing needs to be
                      polished.
                    </p>
                    <p className="qb-lang mb-8 max-w-2xl">
                      <Languages className="w-4 h-4 shrink-0 mt-1" aria-hidden="true" />
                      <span>Speak in Spanish, or any language you like. The transcript follows your phone's language.</span>
                    </p>
                    <div className="space-y-6">
                      {c.prompts.map((p, i) => (
                        <VoiceAnswer
                          key={`${c.id}-${i}`}
                          index={i}
                          prompt={p}
                          accent={c.accent}
                          value={answers[i] ?? {}}
                          onChange={(v) => setAnswers((list) => list.map((x, k) => (k === i ? v : x)))}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 mt-8">
                      <button type="button" onClick={() => setStep("sheet")} className="mpe-btn mpe-btn-ghost">
                        <ArrowLeft className="w-4 h-4" /> Back
                      </button>
                      <button
                        type="button"
                        disabled={answered === 0}
                        onClick={() => setStep("review")}
                        className="mpe-btn mpe-btn-gold disabled:opacity-40"
                      >
                        Review and send <ArrowRight className="w-4 h-4" />
                      </button>
                      <span className="mpe-faint text-sm">
                        {answered} of {c.prompts.length} answered{voiceSecs ? ` · ${fmt(voiceSecs)} of voice` : ""}
                      </span>
                    </div>
                    </>
                    )}
                  </div>
                )}

                {step === "review" && (
                  <div className="max-w-2xl">
                    <h2 data-step-title tabIndex={-1} className="mpe-display text-4xl md:text-5xl mb-3 outline-none">Ready to send?</h2>
                    <p className="mpe-soft text-lg mb-8">
                      {name} · {email}
                      {place ? ` · ${place}` : ""}
                    </p>
                    <div className="space-y-4 mb-8">
                      {c.prompts.map((p, i) => {
                        const a = answers[i] ?? {};
                        const empty = !(a.audio || a.text?.trim() || a.transcript?.trim());
                        return (
                          <div key={i} className="mpe-card p-5" style={{ opacity: empty ? 0.55 : 1 }}>
                            <p className="mpe-serif-italic text-xl mb-2">{p}</p>
                            {empty && <p className="mpe-faint text-sm">Skipped</p>}
                            {a.audio && <audio controls src={a.audio.url} className="w-full my-2" />}
                            {a.transcript && <p className="mpe-soft text-[0.95rem] leading-relaxed">{a.transcript}</p>}
                            {a.text && <p className="text-[0.98rem] leading-relaxed mt-2 whitespace-pre-wrap">{a.text}</p>}
                          </div>
                        );
                      })}
                    </div>
                    {error && (
                      <p role="alert" className="mb-5 font-medium" style={{ color: "#8a3b1e" }}>
                        {error}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-4">
                      <button type="button" onClick={() => setStep("quests")} className="mpe-btn mpe-btn-ghost" disabled={sending}>
                        <ArrowLeft className="w-4 h-4" /> Back
                      </button>
                      <button type="button" onClick={() => send(false)} disabled={sending} className="mpe-btn mpe-btn-gold disabled:opacity-60">
                        <Send className="w-4 h-4" />
                        {sending ? "Sending your voice to Rye..." : "Send it to Rye"}
                      </button>
                    </div>
                  </div>
                )}

                {step === "sent" && (
                  <div className="max-w-2xl" role="status">
                    <Leaf className="w-10 h-10 mpe-gold mb-6" />
                    <h2 data-step-title tabIndex={-1} className="mpe-display text-5xl md:text-6xl mb-5 outline-none">
                      {sentQuick ? "Your event is on its way to " : "Your voice is on its way to "}
                      <span className="mpe-gold-text">Rye</span>.
                    </h2>
                    <p className="text-lg md:text-xl mpe-soft leading-relaxed mb-8">
                      {sentQuick
                        ? "Thank you. I read every booking request myself, and I'll write back to "
                        : "Thank you for taking the time to speak. I listen to every message myself, and I'll write back to "}
                      {email} within a few business days.
                    </p>
                    {(whatsapp || signal) && (
                      <div className="mb-8">
                        <p className="mpe-soft text-lg mb-3">
                          {whatsapp && signal
                            ? "Prefer to message? I'm on WhatsApp and Signal."
                            : `Prefer to message? I'm on ${whatsapp ? "WhatsApp" : "Signal"}.`}
                        </p>
                        <div className="flex flex-wrap gap-3">
                          {whatsapp && (
                            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost">
                              <MessageCircle className="w-4 h-4" aria-hidden="true" /> Message me on WhatsApp
                            </a>
                          )}
                          {signal && (
                            <a href={signal} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost">
                              <MessageCircle className="w-4 h-4" aria-hidden="true" /> Message me on Signal
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <Link href="/" className="mpe-btn mpe-btn-gold">
                        Back to the village
                      </Link>
                      <Link href="/games" className="mpe-btn mpe-btn-ghost">
                        See the games in play
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
    </>
  );
}
