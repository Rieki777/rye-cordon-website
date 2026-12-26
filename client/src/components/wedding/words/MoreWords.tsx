/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "More that you want to say": what a partner may want to say beyond the
 * rite, in four parts: to each other, to the land, to the life we will tend
 * here, and to God as we see God. Every part is optional. A part with words
 * in it stands open, and an empty one is a single line until it is wanted.
 * Each is saved when typing rests, and only that partner writes it. The
 * beloved's words are read under them once there are any.
 */

import { useEffect, useRef, useState } from "react";
import { Button, Card, TextArea } from "@/components/wedding/kit";
import { unsent } from "@/components/wedding/kit/Kept";
import { useWedding } from "@/components/wedding/store";
import { other, toldOf } from "@shared/wedding/terms";
import { LIMITS, VOW_PARTS, type Seat, type VowPart } from "@shared/wedding/types";
import { MORE, PART_COPY, partPrompt, starterFor } from "@shared/wedding/wordsCopy";
import { cap } from "../day/logic";

/** How long typing rests before the words are kept. */
const REST_MS = 900;

type Drafts = Record<VowPart, string>;
type Saving = "saving" | "saved" | "trouble";

const blank = (): Drafts => ({ you: "", land: "", life: "", god: "" });

export default function MoreWords({ seat }: { seat: Seat }) {
  const { view, act, base } = useWedding();
  const plan = view.plan;
  const mine = plan.couple.seats[seat].vows;
  const them = other(seat);
  const theirName = toldOf(plan, them);
  const theirs = plan.couple.seats[them].vows;
  const theirParts = VOW_PARTS.filter((p) => theirs?.[p]?.trim());

  // words that could not be sent before this page went away wait under a name of their own
  const waits = (p: VowPart) => `${base}:more-${p}`;
  const [drafts, setDrafts] = useState<Drafts>(() => {
    const d = { ...blank(), ...(mine ?? {}) };
    for (const p of VOW_PARTS) d[p] = unsent.get(waits(p)) ?? d[p];
    return d;
  });
  const [state, setState] = useState<Partial<Record<VowPart, Saving>>>({});
  // the parts someone opened to write in. One with words in it is always open
  const [opened, setOpened] = useState<Partial<Record<VowPart, boolean>>>({});
  const toFocus = useRef<VowPart | null>(null);
  const [waiting] = useState(() => VOW_PARTS.filter((p) => unsent.has(waits(p))));
  const dirty = useRef(new Set<VowPart>(waiting));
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
    if (done && latest.current[part] === text) {
      dirty.current.delete(part);
      if (unsent.get(waits(part)) === text) unsent.delete(waits(part));
    }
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
    hide();
    // a phone that lost its line tries again when the line is back
    window.addEventListener("online", hide);
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("online", hide);
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", vis);
      for (const p of Array.from(dirty.current)) unsent.set(`${base}:more-${p}`, latest.current[p]);
      hide();
    };
  }, [base]);

  const write = (part: VowPart, text: string) => {
    dirty.current.add(part);
    setDrafts((d) => ({ ...d, [part]: text }));
    setState((s) => ({ ...s, [part]: undefined }));
    // a part someone has typed in stays open, even while they empty it
    setOpened((o) => (o[part] ? o : { ...o, [part]: true }));
    window.clearTimeout(timers.current[part]);
    timers.current[part] = window.setTimeout(() => void keep(part), REST_MS);
  };

  const start = (part: VowPart, from: HTMLElement) => {
    write(part, starterFor(part, plan, seat));
    // the button goes with the line, so the cursor moves into the words
    from.closest("section")?.querySelector("textarea")?.focus();
  };

  return (
    <section className="wrt-more" aria-labelledby="wrt-more-h">
      <h2 id="wrt-more-h" className="m-0 text-[1.7rem] font-medium leading-tight">
        {MORE.title}
      </h2>
      <p className="m-0 mt-2" style={{ color: "var(--wr-soft)" }}>
        {MORE.lead}
      </p>

      <div className="mt-4 flex flex-col gap-3">
        {VOW_PARTS.map((part) => {
          const text = drafts[part];
          const s = state[part];
          if (!text.trim() && !opened[part]) {
            return (
              <section key={part} className="wrt-part" aria-label={PART_COPY[part].title} data-part={part}>
                <h3>{PART_COPY[part].title}</h3>
                <Button
                  variant="quiet"
                  onClick={() => {
                    toFocus.current = part;
                    setOpened((o) => ({ ...o, [part]: true }));
                  }}
                >
                  {MORE.write}
                  <span className="sr-only">: {PART_COPY[part].title}</span>
                </Button>
              </section>
            );
          }
          return (
            <Card key={part} as="section" aria-label={PART_COPY[part].title} data-part={part}>
              <div
                ref={(el) => {
                  if (!el || toFocus.current !== part) return;
                  toFocus.current = null;
                  el.querySelector("textarea")?.focus();
                }}
              >
                <TextArea
                  label={PART_COPY[part].title}
                  hint={partPrompt(part, theirName)}
                  rows={4}
                  dir="auto"
                  maxLength={LIMITS.words}
                  value={text}
                  onChange={(e) => write(part, e.target.value)}
                  onBlur={() => {
                    if (dirty.current.has(part)) void keep(part);
                  }}
                />
              </div>
              {/* the line to begin from, only while the box is empty: words of their own need no offer under them */}
              {text.trim() ? null : (
                <div className="mt-3" data-starter={part}>
                  <p className="wr-hint m-0">{MORE.start}</p>
                  <p className="m-0 mt-1 text-[1.05rem] italic leading-snug" style={{ fontFamily: "var(--wr-serif)" }}>
                    {starterFor(part, plan, seat)}
                  </p>
                  <Button variant="quiet" className="!px-0" onClick={(e) => start(part, e.currentTarget)}>
                    {MORE.begin}
                  </Button>
                </div>
              )}
              {/* a fixed height, so the page below never jumps when this line changes */}
              <p className="wr-hint m-0 mt-1 min-h-[1.6em]" role="status" aria-live="polite">
                {s === "saving" ? "Keeping this" : s === "saved" ? "Kept" : s === "trouble" ? "That did not save. Your words are still here." : ""}
              </p>
            </Card>
          );
        })}
      </div>

      <section className="mt-8" aria-labelledby="words-theirs">
        <h3 id="words-theirs" className="m-0 text-[1.35rem] font-medium">
          {cap(theirName)}&apos;s words
        </h3>
        {theirParts.length ? (
          <div className="mt-3 flex flex-col gap-3">
            {theirParts.map((p) => (
              <Card key={p} as="article" tone="gold" aria-label={PART_COPY[p].title}>
                <h4 className="wr-label m-0 mb-1">{PART_COPY[p].title}</h4>
                <p className="m-0 whitespace-pre-wrap" dir="auto">{theirs?.[p]}</p>
              </Card>
            ))}
          </div>
        ) : (
          <p className="mt-2" style={{ color: "var(--wr-soft)" }}>
            {cap(theirName)} has not written any yet. When there are some, you will read them here.
          </p>
        )}
      </section>
    </section>
  );
}
