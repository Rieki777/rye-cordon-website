/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Our words": what each partner will say on the mound, in four parts: to
 * each other, to the land, to the life we will tend here, and to God as we
 * see God. The books have no vows, and the page says so near the top: these
 * parts are our own weaving, for a couple who want to say more. Every part
 * is optional. Each is saved when typing rests, and only that partner writes
 * it. The beloved's words are read here once they have written any. The
 * server never sends them to anyone but the two partners.
 */

import { useEffect, useRef, useState } from "react";
import { Button, Card, CanonPanel, Page, TextArea } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { WORDS_PANEL } from "@shared/wedding/canon";
import { STAGE_COPY } from "@shared/wedding/copy";
import { other, who } from "@shared/wedding/terms";
import { LIMITS, VOW_PARTS, type Seat, type VowPart } from "@shared/wedding/types";
import { PART_COPY, WORDS_NOTE, partPrompt, starterFor, starterSource } from "@shared/wedding/wordsCopy";
import { cap } from "../day/logic";

/** How long typing rests before the words are kept. */
const REST_MS = 900;

type Drafts = Record<VowPart, string>;
type Saving = "saving" | "saved" | "trouble";

const blank = (): Drafts => ({ you: "", land: "", life: "", god: "" });

export default function WordsStage() {
  const { view } = useWedding();
  if (view.role !== "partner" || !view.seat) {
    return <Page title="This page is for the couple" lead="Our words are private to the two partners." />;
  }
  return <Words seat={view.seat} />;
}

function Words({ seat }: { seat: Seat }) {
  const { view, act, sample } = useWedding();
  const c = STAGE_COPY.words;
  const plan = view.plan;
  const mine = plan.couple.seats[seat].vows;
  const them = other(seat);
  const theirName = who(plan, them);
  const theirs = plan.couple.seats[them].vows;
  const theirParts = VOW_PARTS.filter((p) => theirs?.[p]?.trim());

  const [drafts, setDrafts] = useState<Drafts>(() => ({ ...blank(), ...(mine ?? {}) }));
  const [state, setState] = useState<Partial<Record<VowPart, Saving>>>({});
  const dirty = useRef(new Set<VowPart>());
  const latest = useRef(drafts);
  const timers = useRef<Partial<Record<VowPart, number>>>({});
  latest.current = drafts;

  // words saved from another phone arrive here, unless this part is being typed in right now
  const savedKey = JSON.stringify(mine ?? {});
  useEffect(() => {
    const saved = JSON.parse(savedKey) as Partial<Drafts>;
    setDrafts((d) => {
      let next = d;
      for (const p of VOW_PARTS) {
        if (dirty.current.has(p)) continue;
        const v = saved[p] ?? "";
        if (v !== d[p]) next = { ...next, [p]: v };
      }
      return next;
    });
  }, [savedKey]);

  useEffect(
    () => () => {
      for (const t of Object.values(timers.current)) window.clearTimeout(t);
    },
    [],
  );

  const keep = async (part: VowPart) => {
    window.clearTimeout(timers.current[part]);
    const text = latest.current[part];
    setState((s) => ({ ...s, [part]: "saving" }));
    const done = await act({ step: "couple.set", seat, vows: { [part]: text } });
    if (done && latest.current[part] === text) dirty.current.delete(part);
    setState((s) => ({ ...s, [part]: done ? "saved" : "trouble" }));
  };

  // a phone switching apps, a tab closing, or leaving this page keeps what was typed
  const keepRef = useRef(keep);
  keepRef.current = keep;
  useEffect(() => {
    const hide = () => {
      for (const p of Array.from(dirty.current)) void keepRef.current(p);
    };
    const vis = () => {
      if (document.visibilityState === "hidden") hide();
    };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", vis);
      hide();
    };
  }, []);

  const write = (part: VowPart, text: string) => {
    dirty.current.add(part);
    setDrafts((d) => ({ ...d, [part]: text }));
    setState((s) => ({ ...s, [part]: undefined }));
    window.clearTimeout(timers.current[part]);
    timers.current[part] = window.setTimeout(() => void keep(part), REST_MS);
  };

  /** The starting line, only while the box is empty: words of their own, or the line as they changed it, need no offer under them. */
  const offered = (part: VowPart, text: string) => (text.trim() ? null : starterFor(part, plan, seat));

  const start = (part: VowPart, from: HTMLElement) => {
    const line = offered(part, latest.current[part]);
    if (!line) return;
    write(part, line);
    // the button goes with the line, so the cursor moves into the words
    from.closest("section")?.querySelector("textarea")?.focus();
  };

  return (
    <Page eyebrow={`${cap(who(plan, seat).call)} · private to the two of you`} title={c.title} lead={c.lead} hand={c.hand}>
      <Card tone="river" as="section" aria-labelledby="words-note">
        <h2 id="words-note" className="wr-label m-0 mb-2">
          {WORDS_NOTE.from}
        </h2>
        <p className="m-0 mb-2">{WORDS_NOTE.books}</p>
        <p className="m-0 mb-2">{WORDS_NOTE.ours}</p>
        <p className="m-0 mb-2">{WORDS_NOTE.optional}</p>
        <p className="m-0">{WORDS_NOTE.private}</p>
        {plan.couple.together ? <p className="m-0 mt-2">{WORDS_NOTE.together}</p> : null}
      </Card>
      {sample ? (
        <p className="m-0 mt-4 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          {cap(who(plan, "a").call)} and {who(plan, "b").call} wrote these. Change anything you like: it is gone when you reload.
        </p>
      ) : null}

      <div className="mt-6 flex flex-col gap-4">
        {VOW_PARTS.map((part) => {
          const text = drafts[part];
          const line = offered(part, text);
          const s = state[part];
          return (
            <Card key={part} as="section" aria-label={PART_COPY[part].title}>
              <TextArea
                label={PART_COPY[part].title}
                hint={partPrompt(part, who(plan, them).call)}
                rows={5}
                maxLength={LIMITS.words}
                value={text}
                onChange={(e) => write(part, e.target.value)}
                onBlur={() => {
                  if (dirty.current.has(part)) void keep(part);
                }}
              />
              {line ? (
                <div className="mt-3" data-starter={part}>
                  <p className="wr-hint m-0">{starterSource(part) === "books" ? "The books' own line, spoken after the last plant is named." : "A starting line of mine, not the books'. Change it as you like."}</p>
                  <p className="m-0 mt-1 text-[1.05rem] italic leading-snug" style={{ fontFamily: "var(--wr-serif)" }}>
                    &ldquo;{line}&rdquo;
                  </p>
                  <Button variant="quiet" className="!px-0" onClick={(e) => start(part, e.currentTarget)}>
                    Begin with this line
                  </Button>
                </div>
              ) : null}
              {/* a fixed height, so the page below never jumps when this line changes */}
              <p className="wr-hint m-0 mt-1 min-h-[1.6em]" role="status" aria-live="polite">
                {s === "saving" ? "Keeping this" : s === "saved" ? "Kept" : s === "trouble" ? "That did not save. Your words are still here." : ""}
              </p>
            </Card>
          );
        })}
      </div>

      <section className="mt-8" aria-labelledby="words-theirs">
        <h2 id="words-theirs" className="m-0 text-2xl font-medium">
          {cap(theirName.call)}&apos;s words
        </h2>
        {theirParts.length ? (
          <div className="mt-3 flex flex-col gap-3">
            {theirParts.map((p) => (
              <Card key={p} as="article" tone="gold" aria-label={PART_COPY[p].title}>
                <h3 className="wr-label m-0 mb-1">{PART_COPY[p].title}</h3>
                <p className="m-0 whitespace-pre-wrap">{theirs?.[p]}</p>
              </Card>
            ))}
          </div>
        ) : (
          <p className="mt-2" style={{ color: "var(--wr-soft)" }}>
            {cap(theirName.call)} has not written any yet. You are making this together, so their words will show up here when they do.
          </p>
        )}
      </section>

      <div className="mt-8">
        <CanonPanel panel={WORDS_PANEL} />
      </div>
    </Page>
  );
}
