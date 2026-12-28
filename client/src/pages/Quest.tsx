/*
 * /contact: a letter to Rye. Choose which version of him it's for, say who you
 * are, answer two or three questions out loud or in writing, look it over and
 * send it. Booking a talk is one page. Every step has its own address
 * (?path=village&step=questions), so the phone's Back goes one step back; what
 * was written lives in components/quest/draft.ts, outside the page. Voice notes
 * land in Rye's email and his private /inbox. Rye's voice. No em-dashes.
 */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearch } from "wouter";
import { navigate } from "wouter/use-browser-location";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { JournalPage } from "@/components/journal/Journal";
import Choose from "@/components/quest/Choose";
import Player from "@/components/quest/Player";
import QuickBookingForm, { TALK_TITLES } from "@/components/quest/QuickBookingForm";
import Sent from "@/components/quest/Sent";
import VoiceAnswer, { canRecord, canTranscribe, clock, finishRecording } from "@/components/quest/VoiceAnswer";
import { Before, Field, LINK_HINT, Price, SendIt, Stamp, WhatNext, WithEmail } from "@/components/quest/bits";
import {
  LIMITS,
  answersOf,
  carryQuick,
  chatLinks,
  clearSent,
  emailTrouble,
  getDraft,
  isAnswered,
  lastSent,
  rememberChat,
  rememberSent,
  setAlong,
  setAnswer,
  setQuick,
  setWho,
  useDraft,
  whoIsFine,
  withNote,
  type AnswerValue,
  type Draft,
} from "@/components/quest/draft";
import { asWho, characterById, isPathId, type Character, type PathId } from "@/components/quest/questData";
import { formatInNote, talkInNote } from "@/components/quest/quickBooking";
import { sendLetter } from "@/components/quest/send";
import VoiceButton from "@/components/voice/VoiceButton";
import { useVoices } from "@/components/voice/useVoices";
import { askAbout } from "@/data/roles";
import "@/styles/contact.css";

/** event is the booking page: the Storyteller's first and only step, unless you'd rather talk */
type Step = "choose" | "event" | "about" | "questions" | "review" | "sent";
const LETTER: Step[] = ["about", "questions", "review"];
const MIC_NEXT = "The microphone is on the next page, and typing is just as fine.";

const HERE = "/contact";
const firstStep = (path: PathId): Step => (path === "stage" ? "event" : "about");

function addressOf(path: PathId, step: Step, role?: string | null) {
  const q = new URLSearchParams({ path });
  if (role && path === "crew") q.set("role", role);
  if (step !== firstStep(path)) q.set("step", step);
  return `${HERE}?${q}`;
}

/** where the address says you are, held back to the first step that still needs something from you */
function placeOf(search: string, draft: Draft): { step: Step; path: PathId | null; role: string | null } {
  const q = new URLSearchParams(search);
  const path = q.get("path");
  if (!isPathId(path)) return { step: "choose", path: null, role: null };
  const role = path === "crew" ? (askAbout(q.get("role"))?.id ?? null) : null;
  const want = q.get("step");
  if (want === "sent") return lastSent()?.path === path ? { step: "sent", path, role } : { step: firstStep(path), path, role };
  if (want !== "about" && want !== "questions" && want !== "review") return { step: firstStep(path), path, role };
  if (want !== "about" && !whoIsFine(draft.who)) return { step: "about", path, role };
  if (want === "review" && !answersOf(draft, path, role).some(isAnswered)) return { step: "questions", path, role };
  return { step: want, path, role };
}

const TITLES: Record<Step, string> = {
  choose: "Write to me, or talk",
  event: "Book me to speak",
  about: "Who's speaking",
  questions: "Your answers",
  review: "Ready to send",
  sent: "It reached me",
};

export default function Quest() {
  const search = useSearch();
  const draft = useDraft();
  const { step, path, role } = placeOf(search, draft);
  const c = path ? characterById(path) : null;
  const about = useMemo(() => askAbout(role), [role]);
  const prompts = useMemo(() => (c ? (about ? [about.prompt, ...c.prompts.slice(1)] : c.prompts) : []), [c, about]);

  const answers = path ? answersOf(draft, path, role) : [];

  const [company, setCompany] = useState(""); // honeypot
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* ---------- moving between the steps ---------- */

  const byLink = useRef(false); // a link in the menu or the footer brought you, and not a button here or the Back button
  const answerTo = useRef<number | null>(null); // the question to land on, coming back from the last look
  const go = useCallback((to: string, replace = false) => {
    navigate(to, { replace, state: { from: window.location.pathname + window.location.search } });
    byLink.current = false; // the router has just called this a link too
  }, []);
  /** the page's own Back: the browser's Back when that is where you came from */
  const back = (to: string) => {
    if ((window.history.state as { from?: string } | null)?.from === to) window.history.back();
    else go(to, true);
  };
  const leave = async (to: () => void) => {
    await finishRecording();
    to();
  };

  // the router says when a link is followed. (Listening for Back instead comes too late: the step is drawn before this page hears of it.)
  const shown = useRef(search);
  shown.current = search;
  useEffect(() => {
    const onLink = () => {
      // a link to the page you are on: nothing changes, so it takes you up to its top
      const same = window.location.pathname === HERE && window.location.search === shown.current;
      byLink.current = !same;
      if (same) window.scrollTo({ top: 0 });
    };
    window.addEventListener("pushState", onLink);
    return () => window.removeEventListener("pushState", onLink);
  }, []);

  // the address follows when a step was held back (a shared link, or a reload that lost the only recording)
  useEffect(() => {
    if (!path) return;
    const q = new URLSearchParams(search);
    const want = q.get("step") ?? firstStep(path);
    if (want !== step) navigate(addressOf(path, step, role), { replace: true, state: window.history.state });
  }, [search, path, step, role]);

  // a talk from /speaking, or a note from the trail's score card, is written in for you, once
  useLayoutEffect(() => {
    if (!path) return;
    const note = (new URLSearchParams(search).get("note") ?? "").slice(0, 600);
    if (!note) return;
    if (path === "stage") {
      const talk = talkInNote(note, TALK_TITLES);
      const format = formatInNote(note);
      setQuick(talk ? { talk } : format ? { format } : { notes: withNote(getDraft().quick.notes, note) }); // "Tell me by voice" takes it along
    } else setAnswer(path, 0, (a) => ({ ...a, text: withNote(a.text, note) }), role);
    navigate(addressOf(path, step, role), { replace: true, state: window.history.state });
  }, [search, path, step, role]);

  // a new step starts at its top with the focus on its title; back at the characters, on the one you left
  const place = `${path ?? ""}/${role ?? ""}/${step}`;
  const was = useRef({ place, path });
  useEffect(() => {
    if (was.current.place === place) return;
    const from = was.current.path;
    was.current = { place, path };
    const byHand = !byLink.current;
    byLink.current = false;
    setError(null);
    const jump = (top: number) => window.scrollTo({ top, behavior: "instant" });
    const land = (el: HTMLElement | null, block: ScrollLogicalPosition = "center") => {
      if (!el) return false;
      el.scrollIntoView({ behavior: "instant", block });
      return true;
    };
    if (step === "choose" && byHand && from && land(document.getElementById(`me-${from}`))) {
      document.querySelector<HTMLElement>(`#me-${from} .ct-go`)?.focus({ preventScroll: true });
      return;
    }
    const n = answerTo.current;
    answerTo.current = null;
    if (step === "questions" && n !== null && land(document.getElementById(`q-${n}`), "start")) {
      document.querySelector<HTMLElement>(`#q-${n} button, #q-${n} textarea`)?.focus({ preventScroll: true });
      return;
    }
    jump(0);
    const title = document.querySelector<HTMLElement>("[data-step-title], .ct-head h1");
    title?.setAttribute("data-step-title", "");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
  }, [place, path, step]);

  // after the layout has set the page's own title
  useEffect(() => {
    const t = window.setTimeout(() => {
      document.title = `${TITLES[step]}${c && step !== "event" ? ` | ${c.name}` : ""} | multiplayer.earth`;
    }, 0);
    return () => window.clearTimeout(t);
  }, [step, c]);

  /* ---------- sending ---------- */

  async function send(quick: boolean) {
    if (!c || sending) return;
    setSending(true);
    setError(null);
    const letter = getDraft();
    const res = await sendLetter({ path: c.id, prompts, answers: answersOf(letter, c.id, role), draft: letter, quick, company });
    setSending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    rememberSent({ path: c.id, email: letter.who.email.trim(), quick });
    // only a stored, real message gets Rye's WhatsApp and Signal links back from the server
    rememberChat({ whatsapp: res.whatsapp, signal: res.signal });
    // the address first: an empty letter would otherwise send this step back to the questions
    if (window.location.pathname === HERE) go(addressOf(c.id, "sent"), true);
    clearSent(c.id, quick, role);
  }

  const honeypot = (
    <label className="hidden" aria-hidden="true">
      Company
      <input tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
    </label>
  );

  if (step === "choose" || !c || !path) {
    return (
      <JournalPage className="ct">
        <Choose />
      </JournalPage>
    );
  }

  if (step === "sent") {
    const s = lastSent();
    return (
      <JournalPage className="ct ct-writing">
        <Sent key="sent" c={c} email={s?.email ?? ""} quick={s?.quick ?? false} {...chatLinks()} onAgain={() => go(HERE)} />
      </JournalPage>
    );
  }

  const at = (s: Step) => addressOf(path, s, role);
  // what is filled in already comes along to the questions
  const onTalk = () => {
    carryQuick();
    go(at("about"));
  };
  return (
    <JournalPage className="ct ct-writing">
      <div className="ct-desk" style={{ ["--c" as string]: c.accent }}>
        <Chosen c={c} label={about?.label} onChange={() => leave(() => back(HERE))} />

        <div key={place} className="ex-card ct-sheet">
          {step !== "event" && <Progress at={LETTER.indexOf(step)} />}

          {step === "event" && (
            <>
              <StepTitle>
                Tell me about <span className="mpe-gold-text">your event.</span>
              </StepTitle>
              <QuickBookingForm draft={draft} sending={sending} error={error} onSend={() => send(true)} onTalk={onTalk}>
                {honeypot}
              </QuickBookingForm>
            </>
          )}

          {step === "about" && (
            <AboutYou
              draft={draft}
              c={c}
              asking={Boolean(about)}
              onNext={() => go(at("questions"))}
              onBack={() => back(path === "stage" ? at("event") : HERE)}
              backLabel={path === "stage" ? "The short form" : "Back"}
            >
              {honeypot}
            </AboutYou>
          )}

          {step === "questions" && (
            <Questions
              c={c}
              role={role}
              prompts={prompts}
              answers={answers}
              along={draft.along}
              onAlong={setAlong}
              onBack={() => leave(() => back(at("about")))}
              onNext={() => leave(() => go(at("review")))}
            />
          )}

          {step === "review" && (
            <LastLook
              c={c}
              prompts={prompts}
              answers={answers}
              draft={draft}
              sending={sending}
              error={error}
              onSend={() => send(false)}
              onBack={() => back(at("questions"))}
              onAbout={() => go(at("about"))}
              onAnswer={(i) => {
                answerTo.current = i;
                back(at("questions"));
              }}
            />
          )}
        </div>
      </div>
    </JournalPage>
  );
}

function StepTitle({ children }: { children: ReactNode }) {
  return (
    <h1 data-step-title="" tabIndex={-1} className="mpe-display ct-title">
      {children}
    </h1>
  );
}

/** the version of me you picked: a slim row on a phone, the stamp on the desk on a wide screen */
function Chosen({ c, label, onChange }: { c: Character; label?: string; onChange: () => void }) {
  const voice = useVoices()[c.id];
  return (
    <div className="ct-chosen" role="group" aria-label="The version of me you picked">
      <Stamp c={c} eager />
      <div className="ct-chosen-words">
        <p>
          <span className="mpe-hand ct-meas">{asWho(c)}</span>
          <span className="mpe-display ct-chosen-name">{c.name}</span>
        </p>
        {c.offer && (
          <p className="ct-chosen-price">
            <Price offer={c.offer} />
          </p>
        )}
        {label && <p className="ct-about">{`About: ${label}`}</p>}
        {voice && <VoiceButton voice={voice} name={c.name} className="ct-hear-me" />}
      </div>
      <button type="button" onClick={onChange} className="ct-change" aria-label="Change: choose a different version of me">
        Change
      </button>
    </div>
  );
}

function Progress({ at }: { at: number }) {
  return (
    <p className="ct-progress">
      Step {at + 1} of {LETTER.length}
      <span aria-hidden="true">
        {LETTER.map((s, i) => (
          <i key={s} className={i <= at ? "is-on" : undefined} />
        ))}
      </span>
    </p>
  );
}

function AboutYou({
  draft,
  c,
  onNext,
  onBack,
  backLabel,
  asking,
  children,
}: {
  draft: Draft;
  c: Character;
  /** they came from the roles board, with a role in mind */
  asking: boolean;
  onNext: () => void;
  onBack: () => void;
  backLabel: string;
  children: ReactNode;
}) {
  const { who } = draft;
  const [tried, setTried] = useState(false);
  const noEmail = emailTrouble(who.email);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (whoIsFine(who)) return onNext();
        setTried(true);
        document.getElementById(who.name.trim() ? "q-email" : "q-name")?.focus();
      }}
    >
      <StepTitle>
        First, who's <span className="mpe-gold-text">speaking?</span>
      </StepTitle>
      <p className="ct-lead">
        {canRecord() ? MIC_NEXT : "Your name and a way to write back. The questions are on the next page."}
        {c.id === "crew" && !asking && (
          <>
            {" "}
            Looking for a role? <Link href="/roles">See every open one</Link>.
          </>
        )}
      </p>
      {/* the rows on a phone have room for the price and no more, so what it is stands here */}
      {c.offer && <p className="ct-lead ct-brief">{c.blurb}</p>}
      <div className="ct-fields">
        <Field
          id="q-name"
          name="name"
          label="Your name"
          value={who.name}
          onChange={(name) => setWho({ name })}
          trouble={tried && !who.name.trim() ? "Add your name, so I know who's speaking" : null}
          max={LIMITS.name}
          required
          auto="name"
        />
        <Field
          id="q-email"
          name="email"
          label="Your email"
          type="email"
          inputMode="email"
          value={who.email}
          onChange={(email) => setWho({ email })}
          trouble={tried ? noEmail : null}
          max={LIMITS.email}
          required
          auto="email"
        />
        <Field id="q-place" name="place" label="Where in the world are you? (optional)" value={who.place} onChange={(place) => setWho({ place })} max={LIMITS.place} auto="address-level2" />
        <Field
          id="q-link"
          name="link"
          label={c.id === "stage" ? "A link to the event (optional)" : "A link about you (optional)"}
          inputMode="url"
          value={who.link}
          onChange={(link) => setWho({ link })}
          hint={LINK_HINT}
          max={LIMITS.link}
          auto={c.id === "stage" ? undefined : "url"}
        />
      </div>
      {children}
      <div className="ct-do">
        <button type="submit" className="mpe-btn mpe-btn-gold">
          Next: tell {c.together ? "us" : "me"} about it
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={onBack} className="ct-back">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          {backLabel}
        </button>
      </div>
      <Before c={c} next={c.offer && canRecord() ? MIC_NEXT : undefined} />
    </form>
  );
}

function Questions({
  c,
  role,
  prompts,
  answers,
  along,
  onAlong,
  onNext,
  onBack,
}: {
  c: Character;
  role: string | null;
  prompts: string[];
  answers: AnswerValue[];
  /** write the words down as they talk */
  along: boolean;
  onAlong: (on: boolean) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const [able] = useState(() => ({ record: canRecord(), write: canTranscribe() }));
  const [nudge, setNudge] = useState(false);
  // back from the thank-you: the empty page is not a lost letter
  const [again] = useState(() => lastSent()?.path === c.id && !answers.some(isAnswered));
  const answered = prompts.filter((_, i) => isAnswered(answers[i])).length;
  const some = prompts.length > 2 ? "Answer one, two or all of them." : "Answer one, or both.";
  const voice = answers.reduce((s, a) => s + (a.audio?.seconds ?? 0), 0);
  return (
    <>
      <StepTitle>
        {able.record ? "Talk it out" : "Write it out"} <span className="mpe-gold-text">with me.</span>
      </StepTitle>
      <p className="ct-lead">
        {able.record
          ? `${some} Speak in Spanish, or any language you like, or write.`
          : `This browser can't record, so write to me here. ${some} Nothing needs to be polished.`}
      </p>
      {again && <p className="ct-note">Your last letter reached me. This is a fresh page if you'd like to add something.</p>}
      <div className="ct-qs">
        {prompts.map((p, i) => (
          <VoiceAnswer
            key={`${c.id}-${role ?? ""}-${i}`}
            id={`q-${i}`}
            prompt={p}
            value={answers[i] ?? {}}
            onChange={(change) => setAnswer(c.id, i, change, role)}
            along={along}
            privacy={i === 0 ? "Your recording comes to my private inbox and my email, never onto a public page." : undefined}
          >
            {i === 0 && able.write && (
              <label className="ct-check">
                <input type="checkbox" checked={along} onChange={(e) => onAlong(e.target.checked)} />
                <span>Write your words down as you talk. Your browser does this, and some browsers send the sound to their maker for it.</span>
              </label>
            )}
          </VoiceAnswer>
        ))}
      </div>
      {nudge && answered === 0 && (
        <p className="ct-err" role="alert">
          Answer at least one, out loud or in writing, and I'll have something to answer.
        </p>
      )}
      <div className="ct-do">
        <button
          type="button"
          onClick={async () => {
            await finishRecording();
            if (answersOf(getDraft(), c.id, role).some(isAnswered)) onNext();
            else setNudge(true);
          }}
          className="mpe-btn mpe-btn-gold"
        >
          Look it over
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={onBack} className="ct-back">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back
        </button>
        <span className="ct-count">{`${answered} of ${prompts.length} answered${voice ? ` · ${clock(voice)} of voice` : ""}`}</span>
      </div>
    </>
  );
}

/** the whole letter, as I'll get it */
function LastLook({
  c,
  prompts,
  answers,
  draft,
  sending,
  error,
  onSend,
  onBack,
  onAbout,
  onAnswer,
}: {
  c: Character;
  prompts: string[];
  answers: AnswerValue[];
  draft: Draft;
  sending: boolean;
  error: string | null;
  onSend: () => void;
  onBack: () => void;
  onAbout: () => void;
  onAnswer: (i: number) => void;
}) {
  const { who } = draft;
  const recordings = answers.flatMap((a, i) => (a.audio ? [{ ...a.audio, n: i + 1 }] : []));
  return (
    <>
      <StepTitle>
        Ready <span className="mpe-gold-text">to send?</span>
      </StepTitle>
      <div className="ct-letter">
        <p className="ct-dear">Dear Rye,</p>
        {prompts.map((p, i) => {
          const a = answers[i];
          const gone = Boolean(a?.lost && !a.audio); // they spoke to this one, and the page was reloaded since
          return (
            <div key={i} className="ct-said">
              <h2>{p}</h2>
              {isAnswered(a) && a ? (
                <>
                  {a.audio && <Player url={a.audio.url} length={clock(a.audio.seconds)} />}
                  {a.transcript?.trim() && <p>{a.transcript}</p>}
                  {a.text?.trim() && <p>{a.text}</p>}
                  <button type="button" className="ct-linkbtn" onClick={() => onAnswer(i)} disabled={sending} aria-label={`Change your answer to: ${p}`}>
                    Change
                  </button>
                </>
              ) : gone ? null : (
                <p className="ct-skipped">
                  You skipped this one.{" "}
                  <button type="button" className="ct-linkbtn" onClick={() => onAnswer(i)} disabled={sending} aria-label={`Answer: ${p}`}>
                    Answer it
                  </button>
                </p>
              )}
              {gone && (
                <p className="ct-note">
                  The page was reloaded, and a recording can't come through that.{" "}
                  <button type="button" className="ct-linkbtn" onClick={() => onAnswer(i)} disabled={sending} aria-label={`Tell me again: ${p}`}>
                    Tell me again
                  </button>
                </p>
              )}
            </div>
          );
        })}
        <p className="ct-from">
          {who.name.trim()}
          <span>
            {who.email.trim()}
            {who.place.trim() ? `, ${who.place.trim()}` : ""}
          </span>
          {who.link.trim() && <span className="ct-from-link">{who.link.trim()}</span>}
          <button type="button" className="ct-linkbtn" onClick={onAbout} disabled={sending} aria-label="Change your name or email">
            Change
          </button>
        </p>
      </div>
      <WhatNext c={c} />
      {error && (
        <div role="alert" className="ct-err">
          <p>
            <WithEmail text={error} />
          </p>
          {recordings.length > 0 && (
            <p>
              Want to be sure of your voice? Keep a copy:{" "}
              {recordings.map((r, i) => (
                <Fragment key={r.n}>
                  {i > 0 && ", "}
                  <a href={r.url} download={`for-rye-${r.n}.${r.mime.includes("mp4") ? "m4a" : r.mime.includes("ogg") ? "ogg" : "webm"}`}>
                    recording {r.n}
                  </a>
                </Fragment>
              ))}
            </p>
          )}
        </div>
      )}
      <div className="ct-do">
        <SendIt sending={sending} onClick={onSend} />
        <button type="button" onClick={onBack} className="ct-back" disabled={sending}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back
        </button>
      </div>
    </>
  );
}
