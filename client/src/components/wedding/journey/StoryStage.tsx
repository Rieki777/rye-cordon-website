/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "story" stage: choosing each other. Each partner's word (God or
 * Goddess) and name, the words each will say on the day, how the two met,
 * and whether there are children. Either partner may change either seat, and
 * the other phone follows within a few seconds. When the beloved has not
 * joined yet, their invitation link is shown here with Copy and Share.
 * A couple who chose each other long ago (plan.couple.together) is spoken to
 * as they are: they are not meeting, they are marrying a land.
 */

import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Button, ButtonRow, Card, Check, Field, Notice, Page, Segmented, TextArea } from "@/components/wedding/kit";
import { LinkBox, SAMPLE_LINKS_NOTE } from "@/components/wedding/journey/parts";
import { useStage } from "@/components/wedding/nav";
import { linkFor, useWedding } from "@/components/wedding/store";
import { NEW_WAY, STAGE_COPY, TOGETHER_STORY } from "@shared/wedding/copy";
import { openingWords, other, who } from "@shared/wedding/terms";
import type { Seat, Word } from "@shared/wedding/types";

const NEW_WAY_TOGETHER = NEW_WAY.together;
const WORDS = [
  { value: "Goddess" as Word, label: "Goddess" },
  { value: "God" as Word, label: "God" },
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function welcomeKey(planId: string) {
  return `wr-welcomed-${planId}`;
}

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

  const [writing, setWriting] = useState(!!mine.ownWords);
  const [invite, setInvite] = useState<string | null>(null);
  const [welcome, setWelcome] = useState(false);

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
    return (
      <Card className="mt-4" key={seat}>
        <h2 className="m-0 text-[1.3rem] font-medium">{heading}</h2>
        <Segmented
          label={seat === me ? "You are" : `${cap(w.call)} is`}
          options={WORDS}
          value={s.word}
          onChange={(word) => void act({ step: "couple.set", seat, word })}
        />
        <Field
          key={`${seat}-${s.name ?? ""}`}
          label="Name, if you like"
          defaultValue={s.name ?? ""}
          maxLength={80}
          autoComplete={seat === me ? "given-name" : "off"}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (v !== (s.name ?? "")) void act({ step: "couple.set", seat, name: v || null });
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
      <p className="wr-hint mt-3">Any pairing of the two words is at home here. Either of you can change either one.</p>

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
          <TextArea
            key={`words-${mine.ownWords ?? ""}`}
            label="Your own words"
            hint="Say them the way you would say them to your beloved."
            defaultValue={mine.ownWords ?? ""}
            maxLength={600}
            rows={3}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim();
              if (v !== (mine.ownWords ?? "")) void act({ step: "couple.set", seat: me, ownWords: v || null });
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

      <Card className="mt-6">
        <h2 className="m-0 text-[1.3rem] font-medium">{together ? TOGETHER_STORY.metTitle : "How we met"}</h2>
        <TextArea
          key={`met-${plan.couple.howWeMet ?? ""}`}
          label={together ? TOGETHER_STORY.metLabel : "In a few lines, if you like"}
          hint={together ? TOGETHER_STORY.metHint : "Your guests will read this on their invitation."}
          defaultValue={plan.couple.howWeMet ?? ""}
          maxLength={1200}
          rows={5}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (v !== (plan.couple.howWeMet ?? "")) void act({ step: "couple.story", howWeMet: v || null });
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

      <ButtonRow className="mt-8">
        <Button href={href("place")} size="large">
          On to finding the place
        </Button>
      </ButtonRow>
    </Page>
  );
}
