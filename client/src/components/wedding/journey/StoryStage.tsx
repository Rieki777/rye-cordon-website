/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "story" stage: choosing each other. Each partner's word (God or
 * Goddess) and name, the words each will say on the day, how the two met,
 * and whether there are children. Either partner may change either seat, and
 * the other phone follows within a few seconds. When the beloved has not
 * joined yet, their invitation link is shown here with Copy and Share.
 * A couple who chose each other long ago (plan.couple.together) is spoken to
 * as they are: they are not meeting, they are marrying a land.
 * A land design begun alone has no one to say how they met, so in place of that
 * card it has "Who I hope to meet" (the ring's WhoIHopeToMeet), kept in the
 * design's one story field.
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Button, ButtonRow, CanonPanel, Card, Check, Notice, Page, Segmented } from "@/components/wedding/kit";
import { KeptField, KeptTextArea } from "@/components/wedding/kit/Kept";
import { LinkBox, SAMPLE_LINKS_NOTE } from "@/components/wedding/journey/parts";
import { welcomeKey } from "@/components/wedding/journey/welcome";
import { useStage } from "@/components/wedding/nav";
import { WhoIHopeToMeetBody } from "@/components/wedding/ring/WhoIHopeToMeet";
import { linkFor, useWedding } from "@/components/wedding/store";
import type { CanonPanel as CanonData } from "@shared/wedding/canon";
import { NEW_WAY, STAGE_COPY, TOGETHER_STORY, WHO_MEET } from "@shared/wedding/copy";
import { openingWords, other, who } from "@shared/wedding/terms";
import { LIMITS, type Seat, type Word } from "@shared/wedding/types";

/* ---------------- how we met: three gentle prompts that write the one text ---------------- */

/** How the books tell a courtship's beginning. Close paraphrase, with book and chapter. */
export const MEETING_CANON: CanonData = {
  paraphrase: [
    "In the books' telling of one courtship, two young people see each other at a great summer festival where many villages have come together. They speak for an hour at the edge of the dancing, then each goes home and thinks of the other for a month.",
    "Some time later the young man travels to her village and stays three days. He brings a small carved object he made with his own hands, not as a gift to give, but something to be seen, as evidence of his hands.",
    "It is a story the books tell, and not a rule. Your own meeting is yours.",
  ],
  source: ["Book 8 part 2, Rites of Love: Wedding rites, the deep teaching"],
};

export type MetKey = "where" | "hour" | "hands";

/** Each prompt writes one labeled line into the story. The words before the colon are how a line is found again. */
export const MET_PROMPTS: { key: MetKey; prefix: string; label: string; hint: string; lookBack: { label: string; hint: string } }[] = [
  {
    key: "where",
    prefix: "Where we met:",
    label: "Where we met",
    hint: "A festival, a market, a friend's table, a field.",
    lookBack: { label: "Where we met, long ago", hint: "Think back to where it was." },
  },
  {
    key: "hour",
    prefix: "The hour we first talked:",
    label: "The hour we first talked",
    hint: "What you spoke about, or how the hour felt.",
    lookBack: { label: "The hour we first talked", hint: "Think back to that first long talk." },
  },
  {
    key: "hands",
    prefix: "What my hands made for you:",
    label: "What my hands made for you",
    hint: "Something small, made by hand, that showed what you can do.",
    lookBack: { label: "What my hands made for you", hint: "Something you made then, or still keep from those days." },
  },
];

/** The text of each prompt, read back out of the story. */
export function metParts(story: string | undefined): Record<MetKey, string> {
  const out: Record<MetKey, string> = { where: "", hour: "", hands: "" };
  for (const line of (story ?? "").split("\n")) {
    const p = MET_PROMPTS.find((x) => line.startsWith(x.prefix));
    if (p) out[p.key] = line.slice(p.prefix.length).trim();
  }
  return out;
}

/** The story with one prompt's line written, changed or taken out. Everything else the couple wrote stays as it was. */
export function composeMet(story: string | undefined, key: MetKey, value: string): string {
  const p = MET_PROMPTS.find((x) => x.key === key)!;
  const v = value.replace(/\s+/g, " ").trim();
  const lines = (story ?? "").split("\n");
  const at = lines.findIndex((l) => l.startsWith(p.prefix));
  const line = v ? `${p.prefix} ${v}` : null;
  if (at >= 0) {
    if (line) lines[at] = line;
    else lines.splice(at, 1);
  } else if (line) {
    // a new line goes above what they wrote freely, in the order of the prompts
    const mine = MET_PROMPTS.indexOf(p);
    const rank = (l: string) => MET_PROMPTS.findIndex((x) => l.startsWith(x.prefix));
    const later = lines.findIndex((l) => rank(l) > mine);
    const last = lines.reduce((n, l, i) => (rank(l) >= 0 ? i : n), -1);
    lines.splice(later >= 0 ? later : last + 1, 0, line);
  }
  return lines.join("\n").trim();
}

const NEW_WAY_TOGETHER = NEW_WAY.together;
const WORDS = [
  { value: "Goddess" as Word, label: "Goddess" },
  { value: "God" as Word, label: "God" },
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);


export default function StoryStage() {
  const { view, act, sample, links } = useWedding();
  const { href } = useStage();
  const plan = view.plan;
  const together = !!plan.couple.together;
  const copy = together ? TOGETHER_STORY : STAGE_COPY.story;
  const me: Seat = view.seat ?? "a";
  const mine = plan.couple.seats[me];
  const there = other(me);
  const bJoined = plan.couple.seats.b.joined;
  // a land design begun alone has no one to say how they met: it has a page for who it hopes to meet
  const solo = plan.kind === "land" && !bJoined;

  const [writing, setWriting] = useState(!!mine.ownWords);
  const [invite, setInvite] = useState<string | null>(null);
  const [welcome, setWelcome] = useState(false);
  // the story as last sent, so two of its fields kept close together never undo each other
  const story = useRef(plan.couple.howWeMet);
  const seen = useRef(plan.couple.howWeMet);
  if (seen.current !== plan.couple.howWeMet) story.current = seen.current = plan.couple.howWeMet;

  // the invitation, until the beloved has used it
  useEffect(() => {
    if (sample || bJoined) return;
    let alive = true;
    void links().then((l) => {
      if (alive) setInvite(l?.invite ?? null);
    });
    return () => {
      alive = false;
    };
  }, [sample, bJoined, links]);

  // a welcome the first time the second partner is here
  useEffect(() => {
    if (sample || !bJoined) return;
    try {
      const key = welcomeKey(plan.id);
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, "1");
      setWelcome(true);
    } catch {
      /* storage can be blocked; the welcome is only a kindness */
    }
  }, [sample, bJoined, plan.id]);

  const seatBlock = (seat: Seat, heading: string) => {
    const s = plan.couple.seats[seat];
    const w = who(plan, seat);
    // once the other partner has joined, their word and name are theirs to change, on their own phone
    if (seat !== me && s.joined) {
      return (
        <Card className="mt-4" key={seat}>
          <h2 className="m-0 text-[1.3rem] font-medium">{heading}</h2>
          <dl className="m-0 mt-2">
            <dt className="wr-label">{cap(w.call)} is</dt>
            <dd className="m-0 text-[1.1rem]">{s.word}</dd>
            {s.name ? (
              <>
                <dt className="wr-label mt-3">Name</dt>
                <dd className="m-0 text-[1.1rem]">{s.name}</dd>
              </>
            ) : null}
          </dl>
          <p className="wr-hint mt-3">{cap(w.call)} can change their own on their phone.</p>
        </Card>
      );
    }
    return (
      <Card className="mt-4" key={seat}>
        <h2 className="m-0 text-[1.3rem] font-medium">{heading}</h2>
        <Segmented
          label={seat === me ? "You are" : `${cap(w.call)} is`}
          options={WORDS}
          value={s.word}
          onChange={(word) => void act({ step: "couple.set", seat, word })}
        />
        <KeptField
          key={seat}
          label="Name, if you like"
          saved={s.name ?? ""}
          maxLength={80}
          autoComplete={seat === me ? "given-name" : "off"}
          onKeep={(text) => {
            const v = text.trim();
            return v === (s.name ?? "") || act({ step: "couple.set", seat, name: v || null });
          }}
        />
      </Card>
    );
  };

  return (
    <Page title={copy.title} lead={copy.lead} hand={copy.hand}>
      {welcome ? (
        <Notice tone="good" title="Welcome">
          {me === "b"
            ? `${cap(who(plan, "b").call)}, you are inside your ${together ? "Space of Love" : "wedding"} now.`
            : `${cap(who(plan, "b").call)} has joined. Your ${together ? "Space of Love" : "wedding"} has two people in it now.`}
        </Notice>
      ) : null}

      {seatBlock(me, "You")}
      {seatBlock(there, "Your beloved")}
      <p className="wr-hint mt-3">{bJoined ? "Any pairing of the two words is at home here. Each of you changes your own." : "Any pairing of the two words is at home here. You can change both until your beloved joins."}</p>

      {!bJoined ? (
        <Card tone="gold" className="mt-6">
          <h2 className="m-0 text-[1.3rem] font-medium">Invite your beloved</h2>
          {sample ? (
            <p className="mt-2">{SAMPLE_LINKS_NOTE}</p>
          ) : invite ? (
            <LinkBox
              title="Invitation for your beloved"
              note={together ? NEW_WAY_TOGETHER.inviteNote : "It works once. The first person to open it becomes your beloved in this wedding."}
              url={linkFor(invite)}
              shareText={together ? NEW_WAY_TOGETHER.inviteShare : "Come and plan our wedding with me."}
            />
          ) : (
            <p className="mt-2">One moment, while the invitation is found.</p>
          )}
        </Card>
      ) : null}

      <Card className="mt-6">
        <h2 className="m-0 text-[1.3rem] font-medium">Your opening words</h2>
        <p className="wr-hint">{together ? TOGETHER_STORY.wordsHint : "Each of you says one line to the other at the start of the day."}</p>
        <Segmented
          label="Your words"
          options={[
            { value: "books", label: "The words from the books" },
            { value: "own", label: "We will write our own" },
          ]}
          value={writing ? "own" : "books"}
          onChange={(v) => {
            if (v === "own") setWriting(true);
            else {
              setWriting(false);
              if (mine.ownWords) void act({ step: "couple.set", seat: me, ownWords: null });
            }
          }}
        />
        {writing ? (
          <KeptTextArea
            label="Your own words"
            hint="Say them the way you would say them to your beloved."
            saved={mine.ownWords ?? ""}
            maxLength={600}
            rows={3}
            onKeep={(text) => {
              const v = text.trim();
              return v === (mine.ownWords ?? "") || act({ step: "couple.set", seat: me, ownWords: v || null });
            }}
          />
        ) : null}

        <h3 className="mb-0 mt-6 font-mono text-[0.74rem] font-medium uppercase tracking-[0.1em] text-[var(--wr-label)]">As each of you will say them</h3>
        {(["a", "b"] as Seat[]).map((seat) => (
          <figure key={seat} className="m-0 mt-3">
            <figcaption className="text-[0.95rem] text-[var(--wr-soft)]">
              {cap(who(plan, seat).call)} says
              {seat === me ? " (you)" : ""}
            </figcaption>
            <blockquote className="wr-hand m-0" style={{ fontSize: "1.55rem" }}>
              {openingWords(plan, seat)}
            </blockquote>
          </figure>
        ))}
      </Card>

      {solo ? (
        <Card className="mt-6">
          <h2 className="m-0 text-[1.3rem] font-medium">{WHO_MEET.title}</h2>
          <div className="mt-2">
            <WhoIHopeToMeetBody />
          </div>
        </Card>
      ) : (
        <Card className="mt-6">
          <h2 className="m-0 text-[1.3rem] font-medium">{together ? TOGETHER_STORY.metTitle : "How we met"}</h2>
          {plan.kind === "land" ? null : (
            <div className="mt-2">
              <p className="wr-hint">
                {together ? "Three small questions, if they help you look back. Each answer is written into the story below." : "Three small questions, if they help you begin. Each answer is written into the story below, and you can change it there."}
              </p>
              {MET_PROMPTS.map((p) => {
                const text = metParts(plan.couple.howWeMet)[p.key];
                const words = together ? p.lookBack : p;
                return (
                  <KeptField
                    key={p.key}
                    label={words.label}
                    hint={words.hint}
                    saved={text}
                    maxLength={200}
                    autoComplete="off"
                    onKeep={(typed) => {
                      const v = typed.replace(/\s+/g, " ").trim();
                      if (v === metParts(story.current)[p.key]) return true;
                      const next = composeMet(story.current, p.key, v);
                      if (next.length > LIMITS.story) return false;
                      story.current = next;
                      return act({ step: "couple.story", howWeMet: next || null });
                    }}
                  />
                );
              })}
              <CanonPanel panel={MEETING_CANON} className="mt-3" />
            </div>
          )}
          <KeptTextArea
            label={together ? TOGETHER_STORY.metLabel : "In a few lines, if you like"}
            hint={together ? "Where you began, what you have built, and what you now want to plant. Only the two of you see this. You can put it in your keepsake book if you like." : "Only the two of you see this. You can put it in your keepsake book if you like."}
            saved={plan.couple.howWeMet ?? ""}
            maxLength={1200}
            rows={5}
            onKeep={(typed) => {
              const v = typed.trim();
              if (v === (story.current ?? "")) return true;
              story.current = v;
              return act({ step: "couple.story", howWeMet: v || null });
            }}
          />
          <div className="mt-4">
            <Check
              label="We have children"
              checked={!!plan.couple.children}
              onChange={(e) => void act({ step: "couple.story", children: e.target.checked })}
            />
          </div>
          {plan.couple.children ? (
            <p className="wr-hint mt-2">
              The books have words for taking a beloved&apos;s children into your family. You will find them in{" "}
              <Link className="underline underline-offset-4" href={href("conditions")}>
                the seven conditions
              </Link>
              , under the kin rite.
            </p>
          ) : null}
        </Card>
      )}

      <ButtonRow className="mt-8">
        <Button href={href("place")} size="large">
          On to finding the place
        </Button>
      </ButtonRow>
    </Page>
  );
}
