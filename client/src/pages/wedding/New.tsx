/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /w/new: the first screen of a new wedding. Each partner picks God or
 * Goddess (any pairing is one tap away), the first partner chooses their
 * opening words, and one button makes the wedding. The server answers with
 * two private links, shown here once in full: the first partner's own link,
 * and the invitation for the beloved. The view that comes back is parked in
 * firstViews so the next screen draws without another fetch.
 * The address says which way in this is: ?way=wedding (the default),
 * ?way=together for a couple who chose each other long ago, or ?way=land for
 * one person designing a homestead, who is asked only what to call the land.
 * A hidden text box named "company" is a trap for form-filling robots: people
 * never see it, so it stays empty.
 */

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useSearch } from "wouter";
import { Button, ButtonRow, Card, ErrorBoundary, Field, Notice, Page, Segmented, Select, TextArea, useTitle } from "@/components/wedding/kit";
import { LinkBox } from "@/components/wedding/journey/parts";
import { buildCreateBody, fromParam, fromSteps, startParam, starterSteps, wayFrom } from "@/components/wedding/journey/newBody";
import { firstViews, linkFor, TROUBLE, useWedding, weddingApi, WeddingProvider, type Trouble } from "@/components/wedding/store";
import { LAND_COPY, NEW_WAY, PRIVACY_NOTE, STAGE_COPY } from "@shared/wedding/copy";
import type { PublicDesign } from "@shared/wedding/commons";
import type { Step } from "@shared/wedding/steps";
import { starterById, starterLandFields, STARTERS, type Starter, type StarterId } from "@shared/wedding/starters";
import { softPath } from "@shared/wedding/geometry";
import { booksWords, designTitle } from "@shared/wedding/terms";
import { deviceKind, rememberDesign } from "@/components/wedding/journey/linkMemory";
import { LIMITS, type Climate, type Links, type Word } from "@shared/wedding/types";
import { getDesign } from "./commonsApi";
import "@/styles/wedding.css";

/** Said truthfully: the smallest map is five meters across, so a pot gets a small corner of it. */
const SIZE_SAYS: Partial<Record<StarterId, string>> = { pot: "A small corner, on the smallest map I draw" };

/** How wide each starter's little picture is drawn, so a bigger land looks bigger. */
const PIC_PX: Record<StarterId, number> = { pot: 30, yard: 38, quarter: 46, hectare: 56, bare: 56 };

/** A starter's little picture: its own soft line, the way the map will draw it, or a small pot. */
function StarterPicture({ st }: { st: Starter }) {
  const px = PIC_PX[st.id];
  if (!st.organic) {
    return (
      <svg aria-hidden width={px} height={px} viewBox="0 0 30 30" className="flex-none">
        <ellipse cx="15" cy="10" rx="9" ry="7" fill="#7f9f62" stroke="#2f5236" strokeWidth="1.2" />
        <path d="M8 15 h14 l-2 12 h-10 z" fill="#c98a5a" stroke="#7a5230" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M7 15 h16" stroke="#7a5230" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  const land = starterLandFields(st);
  const pts = land.boundary ?? [];
  const pad = Math.max(land.widthM, land.depthM) * 0.05;
  const h = Math.round((px * (land.depthM + 2 * pad)) / (land.widthM + 2 * pad));
  return (
    <svg aria-hidden width={px} height={h} viewBox={`${-pad} ${-pad} ${land.widthM + 2 * pad} ${land.depthM + 2 * pad}`} className="flex-none">
      <path d={softPath(pts)} fill={st.id === "bare" ? "#f4eadb" : "#c9d9b4"} stroke="#2f5236" strokeWidth={Math.max(land.widthM, land.depthM) * 0.035} strokeLinejoin="round" />
    </svg>
  );
}

const WORDS = [
  { value: "Goddess" as Word, label: "Goddess" },
  { value: "God" as Word, label: "God" },
];

interface Made {
  sid: string;
  links: Links;
}

const CLIMATES: { value: Climate; label: string }[] = [
  { value: "cold", label: "Cold: long winters and deep frost" },
  { value: "temperate", label: "Temperate: four seasons" },
  { value: "mediterranean", label: "Mediterranean: hot dry summers" },
  { value: "subtropical", label: "Subtropical: hot, humid, little frost" },
  { value: "tropical", label: "Tropical: warm all year" },
  { value: "arid", label: "Dry: little rain, hot days" },
];

/** What the books say about beginning small. Close paraphrase, with book and chapter. */
export const BEGIN_SMALL = {
  line: "The books say the smallest true beginning is one tree planted this weekend, even in a pot on a balcony, and that basil on a windowsill counts too.",
  source: "Book 3, Put your vision of happiness into practice. Book 8 part 1, A fine state of affairs.",
};

/**
 * A new land design that begins with something already on it. The design is
 * made and open in this wedding's own store, so the size and the plants go
 * in as ordinary steps, one after another, and then it opens on the design.
 * This runs only inside the provider, because it asks for the wedding.
 */
function Laying({ sid, steps }: { sid: string; steps: Step[] }) {
  const { act, error } = useWedding();
  const [, navigate] = useLocation();
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  useTitle("Laying out your land · Space of Love");

  const run = useCallback(async () => {
    setFailed(false);
    for (const step of steps) {
      const r = await act(step);
      if (!r) {
        setFailed(true);
        return;
      }
    }
    navigate(`/w/${sid}/design`, { replace: true });
  }, [act, navigate, sid, steps]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
  }, [run]);

  return (
    <div className="pt-16 md:pt-24">
      <Page eyebrow={NEW_WAY.land.eyebrow} title={failed ? "Your land is made" : "Laying out your land"} lead={failed ? "I could not place everything just now. The land is yours and nothing is lost. You can try again, or draw the rest by hand." : "One moment, while the first plants go onto the map."}>
        {failed ? (
          <>
            {error ? <Notice tone="care">{TROUBLE[error]}</Notice> : null}
            <ButtonRow className="mt-4">
              <Button size="large" onClick={() => void run()}>
                Try again
              </Button>
              <Button href={`/w/${sid}/design`} variant="outline" size="large">
                On to the design
              </Button>
            </ButtonRow>
          </>
        ) : (
          <p className="wr-hint mt-4" role="status">
            Working.
          </p>
        )}
      </Page>
    </div>
  );
}

/**
 * What shows while the new land is being fetched, or when it cannot be. It
 * must never ask for the wedding, because it sits outside the provider.
 */
function LayingFallback({ status, onBack }: { status: "loading" | "closed" | "resting" | "gone" | "offline"; onBack: () => void }) {
  useTitle("Laying out your land · Space of Love");
  if (status === "loading") {
    return (
      <div className="pt-16 md:pt-24" role="status">
        <Page eyebrow={NEW_WAY.land.eyebrow} title="Laying out your land" lead="One moment, while the first plants go onto the map." />
      </div>
    );
  }
  return (
    <div className="pt-16 md:pt-24">
      <Page eyebrow={NEW_WAY.land.eyebrow} title="I could not keep that just yet" lead="Nothing you typed is lost. Please try once more.">
        <ButtonRow className="mt-4">
          <Button size="large" onClick={onBack}>
            Try again
          </Button>
          <Button href="/space" variant="outline" size="large">
            Back to Space of Love
          </Button>
        </ButtonRow>
      </Page>
    </div>
  );
}

/** The form rests this long after it appears, so a real person is never taken for a robot. */
export const READY_MS = 6000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Kind words for a form that did not go through. They never name an error. */
function kindWords(t: Trouble | "unkept"): string {
  if (t === "offline") return "No signal just now. What you typed is still here, so you can try again when your phone finds a signal.";
  // the limit is five new designs an hour from one place, so the words say an hour, truthfully
  if (t === "slow-down") return "That is as many new designs as one place can begin in an hour. Please try again in an hour. What you typed is still here.";
  return "I could not make that just yet. Nothing you typed is lost, so please try again.";
}

/**
 * Whether the design just made is really there to open: its own key is
 * traded for a session, as opening the link would. The server answers a form
 * it takes for a robot with a believable success that keeps nothing.
 */
async function isStored(key: string): Promise<boolean> {
  const r = await weddingApi.open({ key });
  return r.ok || r.error === "offline";
}

function NewInner() {
  const search = useSearch();
  const way = wayFrom(search);
  const fromId = way === "land" ? fromParam(search) : null;
  const [, navigate] = useLocation();
  const c = STAGE_COPY.story;
  const together = way === "together";
  const [landName, setLandName] = useState("");
  const startedAt = useRef(Date.now());
  // how far this phone's clock is from the server's, once a try has shown it is far enough to matter
  const skew = useRef(0);
  const [ready, setReady] = useState(false);
  const [waitNote, setWaitNote] = useState(`I am getting this ready. The button opens in about ${Math.round(READY_MS / 1000)} seconds.`);
  const [queued, setQueued] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLDivElement>(null);
  const [wordA, setWordA] = useState<Word>("Goddess");
  const [wordB, setWordB] = useState<Word>("God");
  const [nameA, setNameA] = useState("");
  const [nameB, setNameB] = useState("");
  const [own, setOwn] = useState(false);
  const [ownWords, setOwnWords] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | "unkept" | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  // once begun, a phone is taken to the top, where the private link is, and the heading takes the focus
  useEffect(() => {
    if (!made) return;
    window.scrollTo({ top: 0 });
    const h = document.querySelector<HTMLElement>(".wr-page h1");
    if (h) {
      h.setAttribute("tabindex", "-1");
      h.focus({ preventScroll: true });
    }
  }, [made]);
  const [starterId, setStarterId] = useState<StarterId | null>(() => (way === "land" ? startParam(search) : null));
  const [climate, setClimate] = useState<Climate>("temperate");
  const [shared, setShared] = useState<{ state: "none" } | { state: "loading" } | { state: "gone" } | { state: "ok"; design: PublicDesign }>({ state: fromId ? "loading" : "none" });
  const [laying, setLaying] = useState<{ sid: string; steps: Step[] } | null>(null);

  // a design someone shared, to begin from
  useEffect(() => {
    if (!fromId) return;
    let alive = true;
    void getDesign(fromId).then((r) => {
      if (alive) setShared(r.ok ? { state: "ok", design: r.data } : { state: "gone" });
    });
    return () => {
      alive = false;
    };
  }, [fromId]);
  // the form rests until enough time has passed, then says so
  useEffect(() => {
    const tick = window.setInterval(() => {
      const left = startedAt.current + READY_MS - Date.now();
      if (left <= 0) {
        window.clearInterval(tick);
        setReady(true);
        setWaitNote("Ready when you are.");
      } else if (left < 3500) {
        setWaitNote("Nearly ready. About three seconds more.");
      }
    }, 250);
    return () => {
      window.clearInterval(tick);
    };
  }, []);
  useTitle(
    laying
      ? "Laying out your land · Space of Love"
      : made
        ? "You have begun · Space of Love"
        : way === "land"
          ? "Begin a land design · Space of Love"
          : together
            ? "Begin together · Space of Love"
            : "Begin a wedding · Space of Love",
  );

  const starter = starterById(starterId);
  const from = shared.state === "ok" ? shared.design : null;

  const couple = {
    couple: {
      seats: {
        a: { word: wordA, name: nameA.trim() || undefined, joined: true },
        b: { word: wordB, name: nameB.trim() || undefined, joined: false },
      },
    },
  };

  async function begin() {
    if (busy) return;
    const mail = email.trim();
    if (mail && !EMAIL.test(mail)) {
      setEmailError("That does not look like an email address. Check it, or leave it empty.");
      emailRef.current?.querySelector("input")?.focus();
      return;
    }
    setEmailError(null);
    setBusy(true);
    setTrouble(null);
    const r = await weddingApi.create(
      buildCreateBody({ way, wordA, wordB, nameA, nameB, own, ownWords, email, landName, company, startedAt: startedAt.current + skew.current }),
    );
    // the server answers a form it takes for a robot with a believable success that is not kept, so look that the design is there
    const kept = r.ok ? await isStored(r.data.links.me) : false;
    setBusy(false);
    if (r.ok && !kept) {
      // a phone whose clock is off looks too quick to the server: learn the server's time from the answer, so the next try is honest
      const off = Date.parse(r.data.view.plan.createdAt) - Date.now();
      if (Number.isFinite(off) && Math.abs(off) > 1500) skew.current = off;
    }
    if (!r.ok || !kept) {
      setTrouble(r.ok ? "unkept" : r.error);
      window.setTimeout(() => alertRef.current?.focus(), 0);
      return;
    }
    firstViews.set(r.data.sid, r.data.view);
    // lane TRUST: this browser remembers the new design, with its link. A wedding shows both links on the next
    // screen, so its link counts as shown; a land design opens straight on the land, so its first screen shows it once.
    rememberDesign({
      id: r.data.view.plan.id,
      seat: "a",
      sid: r.data.sid,
      title: designTitle(r.data.view.plan),
      kind: deviceKind(r.data.view.plan),
      lastOpened: new Date().toISOString(),
      key: r.data.links.me,
      kept: way !== "land",
    });
    if (way === "land") {
      // a design on its own has no beloved to invite. One that begins with a starter or a shared design opens on the design; any other opens on the land
      const steps = from ? fromSteps(from) : starter ? starterSteps(starter, climate) : null;
      if (steps?.length) {
        setLaying({ sid: r.data.sid, steps });
        return;
      }
      navigate(`/w/${r.data.sid}/${steps ? "design" : "place"}`);
      return;
    }
    setMade({ sid: r.data.sid, links: r.data.links });
  }

  // a person who pressed Enter before the form was ready is carried through when it is
  useEffect(() => {
    if (ready && queued) {
      setQueued(false);
      void begin();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, queued]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) {
      setQueued(true);
      return;
    }
    void begin();
  }

  if (laying) {
    return (
      <WeddingProvider key={laying.sid} sid={laying.sid} first={firstViews.get(laying.sid)} fallback={(status) => <LayingFallback status={status} onBack={() => setLaying(null)} />}>
        <Laying sid={laying.sid} steps={laying.steps} />
      </WeddingProvider>
    );
  }

  if (made) {
    return (
      <div className="pt-16 md:pt-24">
      <Page
        eyebrow={together ? NEW_WAY.together.eyebrow : "Our wedding"}
        title={together ? NEW_WAY.together.madeTitle : "You have begun."}
        lead={together ? NEW_WAY.together.madeLead : "Your wedding now exists, and it is private. Two links belong to it. Keep the first one safe, and send the second to your beloved."}
      >
        <Card className="mt-2">
          <h2 className="m-0 text-[1.3rem] font-medium">Your private link</h2>
          <LinkBox
            title="Your private link"
            note={`Keep it like a house key. Anyone who has it can open your ${together ? "Space of Love" : "wedding"} as you.`}
            url={linkFor(made.links.me)}
          />
        </Card>
        {made.links.invite ? (
          <Card className="mt-4">
            <h2 className="m-0 text-[1.3rem] font-medium">Invite your beloved</h2>
            <LinkBox
              title="Invitation for your beloved"
              note={together ? NEW_WAY.together.inviteNote : "It works once. The first person to open it becomes your beloved in this wedding."}
              url={linkFor(made.links.invite)}
              shareText={together ? NEW_WAY.together.inviteShare : "Come and plan our wedding with me."}
            />
          </Card>
        ) : null}
        <ButtonRow className="mt-6">
          <Button href={`/w/${made.sid}/place`} size="large">
            On to finding the place
          </Button>
        </ButtonRow>
      </Page>
      </div>
    );
  }

  return (
    <div className="pt-16 md:pt-24">
    <Page
      eyebrow={way === "land" ? NEW_WAY.land.eyebrow : together ? NEW_WAY.together.eyebrow : NEW_WAY.wedding.eyebrow}
      title={way === "land" ? NEW_WAY.land.title : together ? NEW_WAY.together.title : c.title}
      lead={way === "land" ? NEW_WAY.land.lead : together ? NEW_WAY.together.lead : c.lead}
      hand={way === "land" ? NEW_WAY.land.hand : together ? NEW_WAY.together.hand : c.hand}
    >
      <form onSubmit={submit} noValidate>
        {way === "land" ? (
          <Card className="mt-4">
            <Field
              label={NEW_WAY.land.landLabel}
              hint={NEW_WAY.land.landHint}
              value={landName}
              onChange={(e) => setLandName(e.target.value)}
              maxLength={LIMITS.name}
              autoComplete="off"
            />
            <Field label={NEW_WAY.land.nameLabel} value={nameA} onChange={(e) => setNameA(e.target.value)} maxLength={80} autoComplete="given-name" />
          </Card>
        ) : null}

        {way === "land" && shared.state === "ok" ? (
          <Card tone="river" className="mt-4" aria-live="polite">
            <h2 className="m-0 text-[1.2rem] font-medium">Starting from a shared design</h2>
            <p className="mt-2 mb-0 text-[1.02rem]">
              Starting from {shared.design.title}, a design shared by {shared.design.by ? shared.design.by : "someone in the library"}.
            </p>
            <p className="wr-hint mt-1">
              You get its land and its plants as a copy of your own. Change anything you like. It stays private to you.
            </p>
          </Card>
        ) : null}
        {way === "land" && shared.state === "loading" ? <p className="wr-hint mt-4" role="status">Looking for that shared design.</p> : null}
        {way === "land" && shared.state === "gone" ? (
          <Notice tone="ask" title="That design is not here" className="mt-4">
            It may have been withdrawn by the person who shared it, or the link may be a little off. You can begin with one of these instead.
          </Notice>
        ) : null}

        {way === "land" && shared.state !== "ok" && shared.state !== "loading" ? (
          <fieldset className="mt-6 border-0 p-0" style={{ minInlineSize: 0 }}>
            <legend className="p-0 text-[1.3rem] font-medium">Where would you like to begin?</legend>
            <p className="wr-hint mt-1">{BEGIN_SMALL.line}</p>
            <p className="wr-hint">{BEGIN_SMALL.source}</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Where would you like to begin?">
              {STARTERS.map((st) => {
                const on = st.id === starterId;
                return (
                  <label
                    key={st.id}
                    className={`wr-card flex min-h-[44px] cursor-pointer flex-col gap-1 ${on ? "wr-card-selected" : ""}`}
                    style={{ padding: "0.9rem 1rem" }}
                  >
                    <span className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="starter"
                        value={st.id}
                        checked={on}
                        onChange={() => setStarterId(st.id)}
                        className="wr-radio"
                      />
                      <span>
                        <span className="block text-[1.1rem] font-semibold leading-snug">{st.name}</span>
                        <span className="block text-[0.95rem] text-[var(--wr-soft)]">{SIZE_SAYS[st.id] ?? st.size}</span>
                      </span>
                      <span className="ml-auto flex h-[46px] w-[56px] flex-none items-center justify-center">
                        <StarterPicture st={st} />
                      </span>
                    </span>
                    <span className="block text-[1rem] leading-snug">{st.line}</span>
                  </label>
                );
              })}
            </div>
            {starter ? (
              <div className="mt-3">
                <Select
                  label="What is it like where you are?"
                  hint="The plants are chosen to suit this. You can change it later."
                  value={climate}
                  onChange={(e) => setClimate(e.target.value as Climate)}
                  options={CLIMATES}
                />
              </div>
            ) : (
              <p className="wr-hint mt-2">Or skip this, and begin with the land itself.</p>
            )}
          </fieldset>
        ) : null}

        {way !== "land" ? (
          <>
        <Card className="mt-4">
          <Segmented label="You are" options={WORDS} value={wordA} onChange={setWordA} />
          <Field label="Your name, if you like" value={nameA} onChange={(e) => setNameA(e.target.value)} maxLength={80} autoComplete="given-name" />
        </Card>
        <Card className="mt-4">
          <Segmented label="Your beloved is" options={WORDS} value={wordB} onChange={setWordB} />
          <Field label="Their name, if you like" value={nameB} onChange={(e) => setNameB(e.target.value)} maxLength={80} autoComplete="off" />
        </Card>
        <p className="wr-hint mt-3">Any pairing of the two words is at home here. You can change them later.</p>

        <Card className="mt-6">
          <h2 className="m-0 text-[1.3rem] font-medium">Your opening words</h2>
          <Segmented
            label="The words you will say first"
            options={[
              { value: "books", label: "The words from the books" },
              { value: "own", label: "We will write our own" },
            ]}
            value={own ? "own" : "books"}
            onChange={(v) => setOwn(v === "own")}
          />
          {own ? (
            <TextArea
              label="Your words"
              hint="Say them the way you would say them to your beloved. You can change them any time."
              value={ownWords}
              onChange={(e) => setOwnWords(e.target.value)}
              maxLength={600}
              rows={4}
            />
          ) : (
            <p className="wr-hand mt-2" style={{ fontSize: "1.6rem" }}>
              {booksWords(couple, "a")}
            </p>
          )}
          <p className="wr-hint mt-2">Your beloved chooses their own words once they join.</p>
        </Card>
          </>
        ) : null}

        <div className="mt-6" ref={emailRef}>
          <Field
            label="Your email, if you like"
            error={emailError}
            hint="So you can get back in from another phone. Only you ever see it."
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setEmailError(null);
            }}
            maxLength={320}
            autoComplete="email"
            inputMode="email"
          />
        </div>

        {/* a trap for robots: people never see or reach this box */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", top: "auto", width: 1, height: 1, overflow: "hidden" }}>
          <input type="text" name="company" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
        </div>

        <details className="mt-6 rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[1rem] font-medium">How this is kept private</summary>
          {(way === "land" ? LAND_COPY.privacy : PRIVACY_NOTE.map((p) => p.replace(` ${NEW_WAY.wedding.hint}`, ""))).map((p) => (
            <p key={p.slice(0, 20)} className="mt-3 text-[0.98rem] text-[var(--wr-soft)]">
              {p}
            </p>
          ))}
        </details>

        {way === "land" ? null : <p className="wr-hint mt-4">{together ? NEW_WAY.together.hint : NEW_WAY.wedding.hint}</p>}

        <div ref={alertRef} tabIndex={-1} role="alert" className="mt-4 outline-none">
          {trouble ? (
            <Notice tone="care" title={false}>
              <p className="m-0">{kindWords(trouble)}</p>
            </Notice>
          ) : null}
        </div>
        <ButtonRow className="mt-4">
          <Button type="submit" size="large" disabled={!ready || busy || shared.state === "loading"}>
            {!ready ? (way === "land" ? "Getting your land ready" : "Getting ready") : busy ? "Beginning" : trouble ? "Try again" : way === "land" ? NEW_WAY.land.begin : "Begin, and invite my beloved"}
          </Button>
        </ButtonRow>
        <p className="wr-hint mt-2" role="status" aria-live="polite">
          {ready && !queued ? "" : queued ? "Almost there. I will begin the moment it is ready." : waitNote}
        </p>
        <p className="wr-hint mt-2">{way === "land" ? NEW_WAY.land.hint : "You get a private link. Keep it like a house key."}</p>
      </form>
    </Page>
    </div>
  );
}

export default function New() {
  const search = useSearch();
  return (
    <ErrorBoundary resetKey={search}>
      <NewInner />
    </ErrorBoundary>
  );
}
