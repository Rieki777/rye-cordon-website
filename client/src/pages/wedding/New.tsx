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

import { useRef, useState, type FormEvent } from "react";
import { useLocation, useSearch } from "wouter";
import { Button, ButtonRow, Card, Field, Notice, Page, Segmented, TextArea } from "@/components/wedding/kit";
import { LinkBox } from "@/components/wedding/journey/parts";
import { buildCreateBody, wayFrom } from "@/components/wedding/journey/newBody";
import { firstViews, linkFor, TROUBLE, weddingApi, type Trouble } from "@/components/wedding/store";
import { LAND_COPY, NEW_WAY, PRIVACY_NOTE, STAGE_COPY } from "@shared/wedding/copy";
import { booksWords } from "@shared/wedding/terms";
import { LIMITS, type Links, type Word } from "@shared/wedding/types";
import "@/styles/wedding.css";

const WORDS = [
  { value: "Goddess" as Word, label: "Goddess" },
  { value: "God" as Word, label: "God" },
];

interface Made {
  sid: string;
  links: Links;
}

export default function New() {
  const way = wayFrom(useSearch());
  const [, navigate] = useLocation();
  const c = STAGE_COPY.story;
  const together = way === "together";
  const [landName, setLandName] = useState("");
  const startedAt = useRef(Date.now());
  const [wordA, setWordA] = useState<Word>("Goddess");
  const [wordB, setWordB] = useState<Word>("God");
  const [nameA, setNameA] = useState("");
  const [nameB, setNameB] = useState("");
  const [own, setOwn] = useState(false);
  const [ownWords, setOwnWords] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [made, setMade] = useState<Made | null>(null);

  const couple = {
    couple: {
      seats: {
        a: { word: wordA, name: nameA.trim() || undefined, joined: true },
        b: { word: wordB, name: nameB.trim() || undefined, joined: false },
      },
    },
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setTrouble(null);
    const r = await weddingApi.create(
      buildCreateBody({ way, wordA, wordB, nameA, nameB, own, ownWords, email, landName, company, startedAt: startedAt.current }),
    );
    setBusy(false);
    if (!r.ok) {
      setTrouble(r.error);
      return;
    }
    firstViews.set(r.data.sid, r.data.view);
    if (way === "land") {
      // a design on its own has no beloved to invite: go straight to the land
      navigate(`/w/${r.data.sid}/place`);
      return;
    }
    setMade({ sid: r.data.sid, links: r.data.links });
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
        {trouble ? <Notice tone="care">{TROUBLE[trouble]}</Notice> : null}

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

        <div className="mt-6">
          <Field
            label="Your email, if you like"
            hint="So you can get back in from another phone. Only you ever see it."
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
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
          {(way === "land" ? LAND_COPY.privacy : PRIVACY_NOTE).map((p) => (
            <p key={p.slice(0, 20)} className="mt-3 text-[0.98rem] text-[var(--wr-soft)]">
              {p}
            </p>
          ))}
        </details>

        {way === "land" ? null : <p className="wr-hint mt-4">{together ? NEW_WAY.together.hint : NEW_WAY.wedding.hint}</p>}

        <ButtonRow className="mt-4">
          <Button type="submit" size="large" disabled={busy}>
            {busy ? "Beginning" : way === "land" ? NEW_WAY.land.begin : "Begin, and invite my beloved"}
          </Button>
        </ButtonRow>
        <p className="wr-hint mt-2">{way === "land" ? NEW_WAY.land.hint : "You get a private link. Keep it like a house key."}</p>
      </form>
    </Page>
    </div>
  );
}
