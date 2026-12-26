/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /w/new: the first screen of a new wedding, on one sheet of paper. Each
 * partner is called God or Goddess, in any pairing. Both words start empty, as
 * Rye decided: the page never guesses who anyone is, and the first line of the
 * vow waits until both are chosen. The first partner picks their first words,
 * and one button makes the wedding. The server answers with two private links,
 * shown here in full: the first partner's own link, and the invitation for the
 * beloved. A phone may drop the page while the invitation is being pasted
 * somewhere else, so this tab remembers which wedding it made (sessionStorage,
 * ?made=1) and asks the server for its links again: no key is kept here. The
 * view that comes back is parked in firstViews so the next screen draws
 * without another fetch.
 * The address says which way in this is: ?way=wedding (the default),
 * ?way=together for a couple who chose each other long ago, or ?way=land for
 * one person designing a homestead, who is asked only what to call the land.
 * A hidden text box named "company" is a trap for form-filling robots: people
 * never see it, so it stays empty.
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown, KeyRound, Mail } from "lucide-react";
import { useLocation, useSearch } from "wouter";
import { Apart, Button, ButtonRow, Card, ErrorBoundary, Field, Notice, Page, Segmented, Select, TextArea, useTitle } from "@/components/wedding/kit";
import { call } from "@/components/wedding/api";
import { LinkBox } from "@/components/wedding/journey/parts";
import { buildCreateBody, fromParam, fromSteps, startParam, starterSteps, wayFrom, wordsToChoose } from "@/components/wedding/journey/newBody";
import { firstViews, linkFor, TROUBLE, useWedding, weddingApi, WeddingProvider, type Trouble } from "@/components/wedding/store";
import { LAND_COPY, NEW_WAY, PRIVACY_NOTE, STAGE_COPY } from "@shared/wedding/copy";
import type { Step } from "@shared/wedding/steps";
import { starterById, starterItems, starterLand, STARTERS, type Starter, type StarterId } from "@shared/wedding/starters";
import StarterPicture from "@/components/wedding/journey/StarterPicture";
import { booksWords, designTitle } from "@shared/wedding/terms";
import { FIRST_WORDS } from "@shared/wedding/wordsCopy";
import { thumbOf, type PublicDesign, type Thumb } from "@shared/wedding/commons";
import { deviceKind, JUST_MADE, rememberDesign } from "@/components/wedding/journey/linkMemory";
import { LIMITS, type Climate, type Links, type Seat, type Word } from "@shared/wedding/types";
import { LITE } from "@/lib/lite";
import { getDesign } from "./commonsApi";
import { preloadStage } from "./registry";
import "@/styles/wedding.css";

/** Said truthfully: the smallest map is five meters across, so a pot gets a small corner of it. */
const SIZE_SAYS: Partial<Record<StarterId, string>> = { pot: "A small corner, on the smallest map I draw" };

const WORDS = [
  { value: "Goddess" as Word, label: "Goddess" },
  { value: "God" as Word, label: "God" },
];

/** While a word is still to be chosen: under each row that waits for one, once Begin was pressed, and in place of the vow's first line. */
export const CHOOSE = {
  a: "Choose the word you are called by.",
  b: "Choose the word for your beloved.",
  line: "Choose a word for each of you, and the first line you will say appears here.",
};

interface Made {
  sid: string;
  /** whose it is, when they gave their names */
  names: string;
  /** the first words the first partner chose */
  words: string;
}

/* ---------------- which one was just made, kept for this tab ---------------- */

const madeParam = (search: string) => new URLSearchParams(search).get("made") === "1";

function readMade(): Made | null {
  try {
    const m = JSON.parse(window.sessionStorage.getItem(JUST_MADE) ?? "null") as Made | null;
    return m && typeof m.sid === "string" && typeof m.words === "string" ? m : null;
  } catch {
    return null;
  }
}
function keepMade(m: Made | null) {
  try {
    if (m) window.sessionStorage.setItem(JUST_MADE, JSON.stringify(m));
    else window.sessionStorage.removeItem(JUST_MADE);
  } catch {
    /* storage can be blocked: then a reload begins again, and /space has the design in its list */
  }
}

/* ---------------- the sheet of paper ---------------- */

/** On a wide screen the page is a sheet lying on a desk; on a phone the paper runs from edge to edge. */
function Desk({ children }: { children: ReactNode }) {
  return <div className="wr-desk">{children}</div>;
}

/* ---------------- each starter, painted ---------------- */

// the map's own hand, fetched apart so the form never waits for it
const MapThumb = lazy(() => import("@/components/wedding/map").then((m) => ({ default: m.MapThumb })));

/** The starter as the map will paint it once it is laid out. */
function starterThumb(st: Starter): Thumb {
  const land = starterLand(st, "temperate");
  const items = starterItems(st, land).filter((it) => it.at) as unknown as PublicDesign["items"];
  return thumbOf({ v: 1, id: st.id, kind: "land", title: st.name, picture: false, sharedAt: "", renewedAt: "", land, items, counts: { plants: 0, layers: [], areaM2: 0, items: items.length } });
}

function StarterPainting({ st }: { st: Starter }) {
  const thumb = useMemo(() => starterThumb(st), [st]);
  return (
    <span className="wr-starter-pic" aria-hidden="true">
      {/* a phone that is saving data gets the small drawing, and none of the map's paintings */}
      {LITE ? (
        <StarterPicture st={st} />
      ) : (
        <Apart instead={<StarterPicture st={st} />}>
          <Suspense fallback={<StarterPicture st={st} />}>
            <MapThumb thumb={thumb} />
          </Suspense>
        </Apart>
      )}
    </span>
  );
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
  line: "The books say you can begin at once, even without land: plant the seed of your family tree in a clay pot on the windowsill, and design the rest in your thoughts.",
  source: "Book 5, Who Are We?: Making it come true, page 118.",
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
    <Desk>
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
    </Desk>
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
      <Desk>
        <div role="status">
          <Page eyebrow={NEW_WAY.land.eyebrow} title="Laying out your land" lead="One moment, while the first plants go onto the map." />
        </div>
      </Desk>
    );
  }
  return (
    <Desk>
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
    </Desk>
  );
}

/** The form rests this long after it appears, so a real person is never taken for a robot. */
export const READY_MS = 6000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Kind words for a form that did not go through. They never name an error. */
function kindWords(t: Trouble | "unkept"): string {
  if (t === "offline") return "That did not reach me. What you typed is still here, so you can try again once your connection is back.";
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
  const [wordA, setWordA] = useState<Word>();
  const [wordB, setWordB] = useState<Word>();
  // Begin was pressed before both words were chosen: each one that is missing says so until it is
  const [early, setEarly] = useState(false);
  const [nameA, setNameA] = useState("");
  const [nameB, setNameB] = useState("");
  const [own, setOwn] = useState(false);
  const [ownWords, setOwnWords] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | "unkept" | null>(null);
  const [made, setMade] = useState<Made | null>(() => (typeof window !== "undefined" && madeParam(search) ? readMade() : null));
  const [links, setLinks] = useState<Links | "lost" | null>(null);
  // after a reload, the links come from the server again, for this browser's own session
  useEffect(() => {
    if (!made || links) return;
    let alive = true;
    void call<Links>("GET", "/links", made.sid).then((r) => alive && setLinks(r.ok ? r.data : "lost"));
    return () => {
      alive = false;
    };
  }, [made, links]);
  // the address says something was begun here, but this tab does not know it any more: say where to find it
  const [begunBefore] = useState(() => typeof window !== "undefined" && madeParam(search) && !readMade());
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
        // the next page's code, fetched while the last lines are typed
        preloadStage("place");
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

  /** the first partner's line from the books, as they will say it to their beloved, once both words are chosen */
  const booksLine = wordA && wordB ? booksWords({ couple: { seats: { a: { word: wordA, joined: true }, b: { word: wordB, joined: false } } } }, "a") : "";
  const toChoose = wordsToChoose({ way, wordA, wordB });
  const missing = (seat: Seat) => (early && toChoose.includes(seat) ? CHOOSE[seat] : undefined);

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
    const now: Made = {
      sid: r.data.sid,
      names: [nameA.trim(), nameB.trim()].filter(Boolean).join(" and "),
      words: own && ownWords.trim() ? ownWords.trim() : booksLine,
    };
    keepMade(now);
    // a reload finds this page again instead of a blank form that would begin a second one
    window.history.replaceState(window.history.state, "", `/w/new?way=${way}&made=1`);
    setLinks(r.data.links);
    setMade(now);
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
    // said at once, whether or not the form is ready: the kit takes the focus to the first word that is missing (kit/Form.tsx)
    setEarly(toChoose.length > 0);
    if (toChoose.length) return;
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
      <Desk>
        <div className="wr-begun">
          <picture aria-hidden="true">
            <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
            <img src="/images/paintings/golden-mobile.webp" alt="" width={720} height={2747} decoding="async" />
          </picture>
          <Page
            eyebrow={together ? NEW_WAY.together.eyebrow : "Your wedding"}
            title={together ? NEW_WAY.together.madeTitle : "You have begun."}
            lead={together ? NEW_WAY.together.madeLead : "Your wedding now exists, and it is private. Two links belong to it. Keep the first one safe, and send the second to your beloved."}
          >
            <div className="wr-begun-words">
              {made.names ? <p className="wr-begun-names">{made.names}</p> : null}
              <p className="wr-hand">{made.words}</p>
            </div>
            {/* each link says what it is once: the box's own label is the card's title */}
            {links === null ? (
              <p className="wr-hint" role="status">
                One moment, while I bring your two links.
              </p>
            ) : links === "lost" ? (
              <Notice tone="ask" title={false}>
                <p className="m-0">I could not bring your two links to this page just now. They are inside, in Settings, whenever you want them.</p>
              </Notice>
            ) : (
              <>
                <Card className="wr-slip">
                  <KeyRound aria-hidden="true" />
                  <LinkBox
                    title="Your private link"
                    note={`Keep it like a house key. Anyone who has it can open your ${together ? "Space of Love" : "wedding"} as you.`}
                    url={linkFor(links.me)}
                  />
                </Card>
                {links.invite ? (
                  <Card className="wr-slip is-letter">
                    <Mail aria-hidden="true" />
                    <LinkBox
                      title="Invitation for your beloved"
                      note={together ? NEW_WAY.together.inviteNote : "It works once. The first person to open it becomes your beloved in this wedding."}
                      url={linkFor(links.invite)}
                      shareText={together ? NEW_WAY.together.inviteShare : "Come and plan our wedding with me."}
                    />
                  </Card>
                ) : null}
              </>
            )}
            {/* sending the invitation is this page's own act, so its button is the filled one and the way on is quieter */}
            <ButtonRow className="mt-6">
              <Button href={`/w/${made.sid}/place`} variant="outline" size="large" onClick={() => keepMade(null)}>
                On to finding the place
              </Button>
            </ButtonRow>
          </Page>
        </div>
      </Desk>
    );
  }

  return (
    <Desk>
      <Page
        eyebrow={way === "land" ? NEW_WAY.land.eyebrow : together ? NEW_WAY.together.eyebrow : NEW_WAY.wedding.eyebrow}
        title={way === "land" ? NEW_WAY.land.title : together ? NEW_WAY.together.title : c.title}
        lead={way === "land" ? NEW_WAY.land.lead : together ? NEW_WAY.together.lead : c.lead}
        hand={way === "land" ? NEW_WAY.land.hand : together ? NEW_WAY.together.hand : c.hand}
      >
        {begunBefore ? (
          <Notice tone="ask" title="You already began one here" className="mt-4">
            <p>
              If you were on your way to it, it is in the list of designs this browser remembers. This page would begin another.
            </p>
            <p>
              <Button href="/space#on-this-device" variant="quiet" className="-ml-[10px]">
                Find your design
              </Button>
            </p>
          </Notice>
        ) : null}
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
              <div className="wr-starters" role="radiogroup" aria-label="Where would you like to begin?">
                {STARTERS.map((st) => {
                  const on = st.id === starterId;
                  return (
                    <label
                      key={st.id}
                      className={`wr-card wr-starter ${on ? "wr-card-selected" : ""}`}
                    >
                      <StarterPainting st={st} />
                      <span className="wr-starter-words">
                        <span className="wr-starter-name">
                          <input
                            type="radio"
                            name="starter"
                            value={st.id}
                            checked={on}
                            onChange={() => setStarterId(st.id)}
                            className="wr-radio"
                          />
                          <span>
                            <span className="block text-[1.2rem] font-semibold leading-snug">{st.name}</span>
                            <span className="block text-[1rem] leading-snug text-[var(--wr-soft)]">{SIZE_SAYS[st.id] ?? st.size}</span>
                          </span>
                        </span>
                        <span className="block text-[1rem] leading-snug">{st.line}</span>
                      </span>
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
              <div className="wr-two">
                <Card className="wr-choice">
                  <Segmented label="You are" options={WORDS} value={wordA} onChange={setWordA} error={missing("a")} />
                  <Field label="Your name, if you like" value={nameA} onChange={(e) => setNameA(e.target.value)} maxLength={80} autoComplete="given-name" />
                </Card>
                <Card className="wr-choice">
                  <Segmented label="Your beloved is" options={WORDS} value={wordB} onChange={setWordB} error={missing("b")} />
                  <Field label="Their name, if you like" value={nameB} onChange={(e) => setNameB(e.target.value)} maxLength={80} autoComplete="off" />
                </Card>
              </div>
              <p className="wr-hint mt-3">Any pairing of the two words is at home here. You can change them later.</p>

              <Card className="mt-6">
                <h2 className="m-0 text-[1.4rem] font-medium">{FIRST_WORDS.title}</h2>
                <p className="wr-hint mt-1">{together ? FIRST_WORDS.together : FIRST_WORDS.when}</p>
                <Segmented
                  label={FIRST_WORDS.label}
                  className="mt-4"
                  options={[
                    { value: "books", label: "The words from the books" },
                    { value: "own", label: "Words of my own" },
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
                ) : booksLine ? (
                  <p className="wr-hand wr-vow">{booksLine}</p>
                ) : (
                  <p className="wr-vow-waits">{CHOOSE.line}</p>
                )}
                <p className="wr-hint mt-3">Your beloved chooses their own words once they join.</p>
              </Card>
            </>
          ) : null}

          <div className="mt-6" ref={emailRef}>
            <Field
              label="Your email, if you like"
              error={emailError}
              hint="So you can get back in from another phone or computer. Only you ever see it."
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

          {/* the fact people most want stands outside; the whole note is one press away */}
          <div className="wr-kept">
            <p>Only the people you give a link can open it, unless you choose to share a copy. You can download it or delete it any time, in Settings.</p>
            <details className="wr-fold">
              <summary>
                How this is kept private
                <ChevronDown aria-hidden="true" />
              </summary>
              {(way === "land" ? LAND_COPY.privacy : PRIVACY_NOTE.map((p) => p.replace(` ${NEW_WAY.wedding.hint}`, ""))).map((p) => (
                <p key={p.slice(0, 20)}>{p}</p>
              ))}
            </details>
          </div>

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
              {!ready ? (way === "land" ? "Getting your land ready" : "Getting ready") : busy ? "Beginning" : trouble ? "Try again" : way === "land" ? NEW_WAY.land.begin : "Begin, and invite your beloved"}
            </Button>
          </ButtonRow>
          <p className="wr-hint mt-2" role="status" aria-live="polite">
            {ready && !queued ? "" : queued ? "Almost there. I will begin the moment it is ready." : waitNote}
          </p>
          <p className="wr-hint mt-2">{way === "land" ? NEW_WAY.land.hint : "You get a private link. Keep it like a house key."}</p>
        </form>
      </Page>
    </Desk>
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
