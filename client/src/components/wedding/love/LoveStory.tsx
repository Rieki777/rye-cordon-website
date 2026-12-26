/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The love story (lane LOVE): the heart of "Choosing each other" for a wedding
 * and a couple already together, and a fold in Settings for two people on a
 * land design. A gentle timeline in date order (undated things after), then
 * each part to fill: how we met, the hour we first talked, what each one's
 * hands made, their first days together, the day we both knew (read
 * from Finding the place, never kept twice), and our story in our own words.
 * Every part keeps itself as it is typed. Partners only: nobody else is ever
 * sent any of it (shared/wedding/view.ts), and this renders nothing for them.
 */

import type { ReactNode } from "react";
import { Link } from "wouter";
import { CanonPanel, Card, Check } from "@/components/wedding/kit";
import { KeptField, KeptTextArea } from "@/components/wedding/kit/Kept";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { LOVE, MEETING_CANON } from "@shared/wedding/love/copy";
import { knewDays, LOVE_LIMITS, looseWords, readLove, timeline, type LoveSetStep } from "@shared/wedding/love/story";
import { TOGETHER_STORY } from "@shared/wedding/copy";
import { other, who } from "@shared/wedding/terms";
import { LIMITS, type Plan, type Seat } from "@shared/wedding/types";
import { LooseDateField } from "./LooseDateField";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How a partner is named in the love story: their name, their word in a wedding, "your co-designer" on a land design. */
export function callOf(plan: Plan, seat: Seat): string {
  const w = who(plan, seat);
  if (w.name) return w.name;
  return plan.kind === "land" ? "your co-designer" : w.call;
}

/** The meeting's telling, cited; a land design cites the chapter without the word it never says. */
const LAND_CANON = { ...MEETING_CANON, source: ["Book 8 part 2, Rites of Love (chapter 9, pages 101 to 119)"] };

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 border-t border-[var(--wr-line)] pt-5">
      <h3 className="m-0 text-[1.15rem] font-medium">{title}</h3>
      <div className="mt-2 flex flex-col gap-3">{children}</div>
    </section>
  );
}

const WHEN = "m-0 font-mono text-[0.8rem] font-medium uppercase tracking-[0.1em] text-[var(--wr-label)]";

/** The timeline: a soft line with a seed at each moment. */
export function LoveTimeline({ plan, me }: { plan: Plan; me: Seat }) {
  const entries = timeline(plan, me, (s) => callOf(plan, s));
  if (!entries.length) return <p className="wr-hint m-0">{LOVE.timelineEmpty}</p>;
  const firstUndated = entries.findIndex((e) => !e.when);
  return (
    <ol className="m-0 list-none p-0" data-love-timeline>
      {entries.map((e, i) => (
        <li
          key={e.key}
          className={`relative pb-5 pl-8 last:pb-0 before:absolute before:left-[4px] before:top-[0.3rem] before:h-[14px] before:w-[18px] before:rounded-[60%_40%_55%_45%] before:border-2 before:border-[var(--wr-forest)] after:absolute after:left-[12px] after:top-[1.35rem] after:bottom-[2px] after:w-[2px] after:rounded-full after:bg-[var(--wr-line-strong)] after:opacity-60 last:after:hidden ${
            e.when ? "before:bg-[var(--wr-sage)]" : "before:border-dashed before:bg-[var(--wr-card)]"
          }`}
          data-undated={e.when ? undefined : ""}
        >
          {i === firstUndated ? <p className={WHEN}>{LOVE.undated}</p> : null}
          {e.when ? <p className={WHEN}>{e.when}</p> : null}
          <p className="m-0 text-[1.05rem] font-medium leading-snug">{e.title}</p>
          {e.text ? <p className="wr-hand m-0 text-[1.35rem] leading-tight text-[var(--wr-soft)]">{e.text}</p> : null}
        </li>
      ))}
    </ol>
  );
}

export function LoveStory() {
  const { view, act } = useWedding();
  const { href } = useStage();
  if (view.role !== "partner") return null;
  const plan = view.plan;
  const me: Seat = view.seat ?? "a";
  const them = other(me);
  const together = !!plan.couple.together;
  const land = plan.kind === "land";
  const { love, story } = readLove(plan);
  const theirJoined = plan.couple.seats[them].joined;
  const set = (patch: Omit<LoveSetStep, "step">) => act({ step: "love.set", ...patch });
  const keepText = (key: "metPlace" | "hour" | "hands" | "daysWords", now: string) => (typed: string) => {
    const v = typed.replace(/\s+/g, " ").trim();
    return v === now || set({ [key]: v || null });
  };
  const knew = knewDays(plan);
  const theirHands = love.hands?.[them];

  return (
    <Card className="mt-6" data-love-story>
      <h2 className="m-0 text-[1.3rem] font-medium">{LOVE.title}</h2>
      <p className="wr-hint mt-1">{LOVE.lead}</p>

      <section className="mt-4" aria-labelledby="love-timeline-h">
        <h3 id="love-timeline-h" className="m-0 font-mono text-[0.8rem] font-medium uppercase tracking-[0.1em] text-[var(--wr-label)]">
          {LOVE.timeline}
        </h3>
        <div className="mt-3">
          <LoveTimeline plan={plan} me={me} />
        </div>
      </section>

      <Part title={together ? TOGETHER_STORY.metTitle : LOVE.metTitle}>
        <KeptField
          label={together ? LOVE.metPlaceBack.label : LOVE.metPlace.label}
          hint={together ? LOVE.metPlaceBack.hint : LOVE.metPlace.hint}
          saved={love.metPlace ?? ""}
          maxLength={LOVE_LIMITS.line}
          autoComplete="off"
          onKeep={keepText("metPlace", love.metPlace ?? "")}
        />
        <LooseDateField label={LOVE.metOn.label} saved={love.metOn} onKeep={(v) => set({ metOn: v })} />
        <p className="wr-hint m-0">{LOVE.metOn.hint}</p>
      </Part>

      <Part title={LOVE.hour.label}>
        <KeptField
          label={together ? LOVE.hourBack.label : LOVE.hour.label}
          hint={together ? LOVE.hourBack.hint : LOVE.hour.hint}
          saved={love.hour ?? ""}
          maxLength={LOVE_LIMITS.line}
          autoComplete="off"
          onKeep={keepText("hour", love.hour ?? "")}
        />
      </Part>

      <Part title={LOVE.handsTitle}>
        <p className="wr-hint m-0">{LOVE.handsLead}</p>
        <KeptField label={LOVE.handsMine} saved={love.hands?.[me] ?? ""} maxLength={LOVE_LIMITS.line} autoComplete="off" onKeep={keepText("hands", love.hands?.[me] ?? "")} />
        <div>
          <p className="wr-label m-0">{LOVE.handsTheirs(callOf(plan, them))}</p>
          {theirHands ? (
            <p className="wr-hand m-0 text-[1.4rem] leading-tight">{theirHands}</p>
          ) : (
            <p className="wr-hint m-0">{theirJoined ? LOVE.handsNotYet(cap(callOf(plan, them))) : LOVE.handsWaiting(cap(callOf(plan, them)))}</p>
          )}
        </div>
      </Part>

      <Part title={LOVE.daysTitle}>
        <p className="m-0">{LOVE.daysLead}</p>
        <CanonPanel panel={land ? LAND_CANON : MEETING_CANON} />
        <LooseDateField label={LOVE.daysFrom} saved={love.daysFrom} onKeep={(v) => set({ daysFrom: v })} />
        <LooseDateField label={LOVE.daysTo} saved={love.daysTo} onKeep={(v) => set({ daysTo: v })} />
        <KeptTextArea
          label={LOVE.daysWords.label}
          hint={LOVE.daysWords.hint}
          saved={love.daysWords ?? ""}
          maxLength={LOVE_LIMITS.words}
          rows={3}
          onKeep={(typed) => {
            const v = typed.trim();
            return v === (love.daysWords ?? "") || set({ daysWords: v || null });
          }}
        />
      </Part>

      {land && !knew.length ? null : (
      <Part title={LOVE.knewTitle}>
        {knew.length ? (
          knew.map((k) => (
            <p key={k.id} className="m-0">
              {LOVE.knewKept(looseWords(k.on), k.name)}
            </p>
          ))
        ) : (
          <p className="wr-hint m-0">{LOVE.knewNone}</p>
        )}
        {land ? null : (
          <p className="m-0">
            <Link className="inline-flex min-h-[44px] items-center underline underline-offset-4" href={href("place")}>
              {LOVE.knewLink}
            </Link>
          </p>
        )}
      </Part>
      )}

      <Part title={LOVE.ownTitle}>
        <KeptTextArea
          label={together ? TOGETHER_STORY.metLabel : "In a few lines, if you like"}
          hint={
            together
              ? "Where you began, what you have built, and what you now want to plant. Only the two of you see this. You can put it in your keepsake book if you like."
              : "Only the two of you see this. You can put it in your keepsake book if you like."
          }
          saved={story}
          maxLength={LIMITS.story}
          rows={5}
          onKeep={(typed) => {
            const v = typed.trim();
            return v === story || set({ story: v || null });
          }}
        />
        <Check label="We have children" checked={!!plan.couple.children} onChange={(e) => void act({ step: "couple.story", children: e.target.checked })} />
        {plan.couple.children && !land ? (
          <p className="wr-hint m-0">
            The books have a rite for becoming one family with a beloved&apos;s children. You will find it in{" "}
            <Link className="underline underline-offset-4" href={href("conditions")}>
              your seven questions
            </Link>
            , under the name Taking a beloved&apos;s children into your kin.
          </p>
        ) : null}
      </Part>
    </Card>
  );
}
