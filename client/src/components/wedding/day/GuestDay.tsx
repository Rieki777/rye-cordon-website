/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The wedding day in a guest's or a household's hand. Before the speech it is
 * the plan for their gift. While the speech runs it is calm until the couple
 * name their plant, then the whole screen turns gold and says where to walk.
 * Then planting, then a quiet thank you.
 */

import { useMemo } from "react";
import { Button, Card, Empty, Hand, Page } from "@/components/wedding/kit";
import LandMap from "@/components/wedding/map/LandMap";
import { useStage } from "@/components/wedding/nav";
import { usePace, useWedding } from "@/components/wedding/store";
import { num } from "@/components/wedding/kit/num";
import { DAY } from "@shared/wedding/copy";
import { ROUNDS, dayWords, laterRounds, roundName, seedKind } from "@shared/wedding/dayWords";
import { SeedNote } from "@/components/wedding/circle/ui";
import { itemName } from "@shared/wedding/geometry";
import { spotNumbers, walkTo } from "@shared/wedding/land";
import { firstName, namingKind } from "@shared/wedding/terms";
import { ROLE_KIND, type Item } from "@shared/wedding/types";
import { Big, Label, OfflineLine, Quiet } from "./bits";
import { useBuzzOnTurn, useOnline, useWakeLock } from "./hooks";
import { careLine, claimsToArrive, dayLines, plantingSplit, roundLines, scrub, seasonOf, speakerFor, stretchText, whenText } from "./logic";

/** A tree goes into the ground. A song, a loaf or a day of work is simply here, and a hive or a bench is in its place. */
export function plantedWords(item: Pick<Item, "role" | "at">): { ask: string; done: string } {
  if (ROLE_KIND[item.role] === "plant") return { ask: "It is in the ground", done: "It is in the ground. Thank you." };
  return item.at ? { ask: "It is in its place", done: "It is in its place. Thank you." } : { ask: "It is here", done: "It is here. Thank you." };
}

function useGuestFacts() {
  const { view, error } = useWedding();
  const online = useOnline();
  const { plan, day } = view;
  const claims = view.circle.claims;
  const mine = useMemo(() => claims.filter((c) => c.mine && !c.pending), [claims]);
  const byItem = useMemo(() => new Map(plan.items.map((i) => [i.id, i])), [plan.items]);
  const spots = useMemo(() => spotNumbers(plan, day), [plan, day]);
  const lines = useMemo(() => dayLines(plan, day, claims), [plan, day, claims]);
  // one entry for each of my gifts that goes in on the day
  const gifts = useMemo(
    () =>
      mine.flatMap((c) => {
        const item = byItem.get(c.itemId);
        return item && item.when === "day" ? [{ claim: c, item, spot: spots[item.id] }] : [];
      }),
    [mine, byItem, spots],
  );
  const w = dayWords(plan);
  return { view, plan, day, claims, mine, byItem, spots, lines, gifts, w, offline: error === "offline" || !online };
}
type Facts = ReturnType<typeof useGuestFacts>;

function Gift({ f, g, children }: { f: Facts; g: Facts["gifts"][number]; children?: React.ReactNode }) {
  const care = careLine(g.item);
  const stretch = stretchText(g.item, f.claims, g.claim.id);
  return (
    <Card className="mt-3" as="article">
      <div className="flex items-start gap-3">
        <span role="img" className="flex h-14 min-w-14 flex-none items-center justify-center rounded-full border-2 border-[#2B2419] px-1 text-[1.5rem] font-semibold" aria-label={g.spot !== undefined ? `Spot ${g.spot}` : "No spot"}>
          {g.spot ?? "Gate"}
        </span>
        <div className="min-w-0">
          <h3 className="m-0 text-[1.4rem] font-semibold leading-tight">{scrub(g.item.label) || itemName(g.item, namingKind(f.plan))}</h3>
          {g.claim.qty > 1 ? <p className="m-0 text-[#4A3F30]">You are bringing {g.claim.qty}.</p> : null}
        </div>
      </div>
      <p className="mt-3 text-[1.1rem]">{walkTo(g.item, f.plan)}</p>
      {stretch ? <p className="mt-1 text-[1.1rem] font-medium">{stretch}</p> : null}
      {care ? <p className="mt-1 text-[1.05rem] text-[#4A3F30]">{care}</p> : null}
      {seedKind(g.item) ? <SeedNote kind={seedKind(g.item)!} className="mt-2 text-[1.05rem] text-[#4A3F30]" /> : null}
      {children}
    </Card>
  );
}

/* ---------------- before ---------------- */

function Before({ f }: { f: Facts }) {
  const { href } = useStage();
  const { day } = f;
  return (
    <Page title={f.w.dayName} lead={whenText(day) ? `${whenText(day)}${day.placeName ? `, ${scrub(day.placeName)}` : ""}.` : f.w.day.notSet} hand="Come as you are, and bring what your hands can carry.">
      {f.offline ? <OfflineLine /> : null}
      <section aria-labelledby="yg">
        <h2 id="yg" className="m-0 mt-4 text-[1.5rem] font-medium">
          {f.gifts.length > 1 ? f.w.bring.dayMany : f.w.bring.dayOne}
        </h2>
        {f.gifts.length ? (
          f.gifts.map((g) => <Gift key={g.claim.id} f={f} g={g} />)
        ) : (
          <Empty action={<Button href={href("circle")}>See what is still open</Button>}>You are not bringing anything yet. If something calls to you, you can still choose it.</Empty>
        )}
      </section>
      <p className="mt-6 rounded-lg border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-2 text-[1.05rem]">{f.w.day.paperFirst}</p>
      <p className="mt-3 text-[#4A3F30]">{f.w.day.onTheMorning}</p>
      <LaterRounds f={f} />
    </Page>
  );
}

/* ---------------- the speech ---------------- */

function YourTurn({ f }: { f: Facts }) {
  const { act } = useWedding();
  const { day, plan, lines } = f;
  const at = Math.min(Math.max(0, day.at), Math.max(0, lines.length - 1));
  const line = lines[at];
  const item = f.byItem.get(line.itemId) as Item;
  const ids = claimsToArrive(
    line,
    f.mine.map((c) => c.id),
    day.arrived,
  );
  const myName = firstName(f.mine.find((c) => c.id === ids[0])?.name ?? "");
  const said = at >= 0 ? lines[at] : undefined;
  const speaker = f.w.reader.speaker(speakerFor(plan.settings.speakers, at));
  const arrive = async () => {
    for (const id of ids) await act({ step: "day.arrive", claimId: id, here: true });
  };
  return (
    <div className="fixed inset-0 z-[3000] overflow-y-auto bg-[#FFF4C9] text-[#2B2419]" role="region" aria-label="Your turn">
      <div className="wr mx-auto flex min-h-full w-full max-w-5xl flex-col gap-3 !bg-transparent px-5 pb-8 pt-5 md:flex-row md:items-start md:gap-8 md:pt-10">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <Label>
            {scrub(f.w.day.turnLabel)}
            {day.date ? ` · ${whenText({ date: day.date })}` : ""}
          </Label>
          <h1 className="m-0 text-[clamp(3rem,9vw,5.5rem)] font-semibold leading-none tracking-[-0.015em]">
            {DAY.yourTurn}
            {myName ? `, ${myName}` : ""}.
          </h1>
          <p className="m-0 text-[1.6rem] font-medium leading-[1.15]">
            Walk to <b>spot {line.spot}</b>
            {item ? `, with ${scrub(item.label)}` : ""}.
          </p>
          <p className="m-0 text-[1.15rem] text-[#4A3F30]">{item ? walkTo(item, plan) : ""}</p>
          {said ? (
            <Hand className="!text-[1.6rem] !text-[#1F4A4A]">
              {f.w.day.justSaid(speaker, said.text)}
            </Hand>
          ) : null}
          <div className="mt-auto pt-3">
            <Big onClick={() => void arrive()}>I am on my spot</Big>
            <p className="mt-3 text-center text-[1.05rem] text-[#4A3F30]">When everyone is standing, you all plant together.</p>
          </div>
        </div>
        <div className="w-full max-w-[460px] flex-none self-center overflow-hidden rounded-[18px] border-2 border-[#B8741A] bg-[#FFFDF6] md:self-start">
          <LandMap
            plan={plan}
            season={seasonOf(day.date, plan.land.hemisphere)}
            years={0}
            spots={f.spots}
            highlight={[line.itemId]}
            claimed={{ [line.itemId]: { label: myName || undefined, full: true, mine: true } }}
            label={`The land from above. Spot ${line.spot} is ringed in gold. The gate is where the walk begins.`}
          />
        </div>
      </div>
    </div>
  );
}

/** How often a phone in the circle asks for news while the speech is read (the day itself asks every 2.5 seconds). */
export const SPEECH_PACE_MS = 1200;

/** The top of the speech screen once a household is standing on its spot. */
export const ON_SPOT = {
  title: "You are on your spot",
  line: "Stay there and listen. When everyone is standing, you all plant together.",
};

function Calm({ f }: { f: Facts }) {
  const { act } = useWedding();
  const { day, lines, gifts } = f;
  const n = lines.length;
  const at = Math.min(Math.max(0, day.at), Math.max(0, n - 1));
  const line = lines[at];
  // once they are standing on their spot, the top of the screen says so, where a phone can see it
  const standing = gifts.some((g) => f.day.arrived.includes(g.claim.id));
  return (
    <Page title={standing ? ON_SPOT.title : f.w.day.calmTitle} lead={line ? line.text : f.w.day.calmLead}>
      {f.offline ? <OfflineLine /> : null}
      {standing ? (
        <p className="mt-3 flex items-center gap-2 text-[1.2rem] font-semibold text-[#234029]" role="status" data-on-spot>
          <span aria-hidden className="inline-block h-4 w-4 flex-none rounded-full bg-[#2F5236]" />
          {ON_SPOT.line}
        </p>
      ) : null}
      {n ? (
        <p className="mt-4 text-[1.3rem] font-medium" role="status">
          {at + 1} of {n} named.
        </p>
      ) : null}
      <section aria-labelledby="mg">
        <h2 id="mg" className="m-0 mt-6 text-[1.5rem] font-medium">
          {gifts.length > 1 ? f.w.bring.dayMany : f.w.bring.dayOne}
        </h2>
        {gifts.length ? (
          gifts.map((g) => {
            const arrivedHere = f.day.arrived.includes(g.claim.id);
            const idx = lines.findIndex((l) => l.itemId === g.item.id);
            const passed = idx >= 0 && idx < at;
            return (
              <Gift key={g.claim.id} f={f} g={g}>
                {arrivedHere ? (
                  <p className="mt-3 flex items-center gap-2 text-[1.2rem] font-semibold text-[#234029]" role="status">
                    <span aria-hidden className="inline-block h-4 w-4 rounded-full bg-[#2F5236]" />
                    You are standing here.
                  </p>
                ) : passed ? (
                  <div className="mt-3">
                    <Big size="large" onClick={() => void act({ step: "day.arrive", claimId: g.claim.id, here: true })}>
                      I am on my spot
                    </Big>
                  </div>
                ) : (
                  <p className="mt-3 text-[1.05rem] text-[#4A3F30]">Stay close. This screen will turn gold when it is your turn.</p>
                )}
                {arrivedHere ? (
                  <Quiet onClick={() => void act({ step: "day.arrive", claimId: g.claim.id, here: false })}>I am not there yet</Quiet>
                ) : null}
              </Gift>
            );
          })
        ) : (
          <p className="mt-2 text-[1.1rem] text-[#4A3F30]">You are not bringing a plant today. Stand close and listen. You are part of this.</p>
        )}
      </section>
    </Page>
  );
}

function Speech({ f }: { f: Facts }) {
  useWakeLock(true);
  // the reader moves on every few seconds, so this screen asks more often while the speech is read
  usePace(SPEECH_PACE_MS);
  const at = Math.min(Math.max(0, f.day.at), Math.max(0, f.lines.length - 1));
  const line = f.lines[at];
  const ids = claimsToArrive(
    line,
    f.mine.map((c) => c.id),
    f.day.arrived,
  );
  const turn = ids.length > 0;
  useBuzzOnTurn(turn, `${at}:${line?.itemId ?? ""}`);
  return turn ? <YourTurn f={f} /> : <Calm f={f} />;
}

/* ---------------- planting and after ---------------- */

function Planting({ f }: { f: Facts }) {
  const { act } = useWedding();
  const items = f.gifts.filter((g, i) => f.gifts.findIndex((o) => o.item.id === g.item.id) === i);
  return (
    <div className="wr mx-auto w-full max-w-3xl px-4 pb-10 pt-4">
      <h1 className="m-0 text-[clamp(2.75rem,10vw,4.5rem)] font-semibold leading-[1.04] tracking-[-0.015em]">{DAY.plantNow}</h1>
      {f.offline ? <OfflineLine /> : null}
      {items.length ? (
        items.map((g) => {
          const on = f.day.planted.includes(g.item.id);
          return (
            <Card key={g.item.id} className="mt-4" tone={on ? "selected" : "plain"} as="article">
              <p className="m-0 text-[1.3rem] font-semibold">
                {g.spot !== undefined ? `Spot ${g.spot}: ` : ""}
                {scrub(g.item.label) || itemName(g.item, namingKind(f.plan))}
              </p>
              {seedKind(g.item) ? <SeedNote kind={seedKind(g.item)!} className="mt-2 text-[1.05rem] text-[#4A3F30]" /> : null}
              <div className="mt-3">
                {on ? (
                  <>
                    <p className="m-0 mb-2 text-[1.3rem] font-semibold text-[#234029]" role="status">
                      {plantedWords(g.item).done}
                    </p>
                    <Quiet onClick={() => void act({ step: "item.planted", itemId: g.item.id, planted: false })}>Not yet</Quiet>
                  </>
                ) : (
                  <Big onClick={() => void act({ step: "item.planted", itemId: g.item.id, planted: true })}>{plantedWords(g.item).ask}</Big>
                )}
              </div>
            </Card>
          );
        })
      ) : (
        <p className="mt-4 text-[1.3rem]">Plant together with everyone, wherever you are standing.</p>
      )}
    </div>
  );
}

function Done({ f }: { f: Facts }) {
  const { href } = useStage();
  // the land is called planted only when it is: a day closed with plants still out of the ground says so
  const { plants } = plantingSplit(f.plan, f.day);
  const done = plants.filter((r) => f.day.planted.includes(r.item.id)).length;
  const whole = done >= plants.length;
  return (
    <Page title={whole ? "The land is planted" : `${f.w.dayName} is closed`} lead={whole ? f.w.day.afterPlanting : `${num(done)} of ${num(plants.length)} plants are marked as planted.`}>
      {f.offline ? <OfflineLine /> : null}
      <Button size="large" href={href("living")}>
        Open the living map
      </Button>
      <LaterRounds f={f} />
    </Page>
  );
}

/* ---------------- the plants that wait for a later season ---------------- */

/**
 * The plants this person is bringing for a later round, each with its number
 * on that round's own list and its walk from the gate. A planting day for a
 * later round has no gold "your turn" that every phone follows, because the
 * model does not say which round the day is on. Each person marks their own
 * plant in the ground. A wedding shows this only once its day is done.
 */
function LaterRounds({ f }: { f: Facts }) {
  const { act } = useWedding();
  const show = f.plan.kind === "land" || f.day.phase === "done";
  const rounds = laterRounds(f.plan.items);
  const mine = new Set(f.mine.map((c) => c.itemId));
  if (!show) return null;
  const mineRounds = rounds
    .map((r) => ({ ...r, ...roundLines(f.plan, f.day, f.claims, r.name), held: r.items.filter((i) => mine.has(i.id)) }))
    .filter((r) => r.held.length > 0);
  if (!mineRounds.length) return null;
  return (
    <section aria-labelledby="later-h" className="mt-8" data-later-rounds>
      <h2 id="later-h" className="m-0 text-[1.5rem] font-medium">
        {ROUNDS.guestHeading}
      </h2>
      <p className="mt-1 text-[#4A3F30]">{ROUNDS.guestLead}</p>
      {mineRounds.map((r) => (
        <div key={r.name} className="mt-4">
          <Label>{roundName({ round: r.name })}</Label>
          {r.held.map((item) => {
            const spot = r.lines.find((l) => l.itemId === item.id)?.spot;
            const on = f.day.planted.includes(item.id);
            return (
              <Card key={item.id} className="mt-2" tone={on ? "selected" : "plain"} as="article">
                <p className="m-0 text-[1.3rem] font-semibold">
                  {spot !== undefined ? `Spot ${spot}: ` : ""}
                  {scrub(item.label) || itemName(item, namingKind(f.plan))}
                </p>
                <p className="mt-2 text-[1.05rem]">{walkTo(item, f.plan)}</p>
                {seedKind(item) ? <SeedNote kind={seedKind(item)!} className="mt-2 text-[1.05rem] text-[#4A3F30]" /> : null}
                <div className="mt-3">
                  {on ? (
                    <>
                      <p className="m-0 mb-2 text-[1.2rem] font-semibold text-[#234029]" role="status">
                        {ROUNDS.marked}
                      </p>
                      <Quiet onClick={() => void act({ step: "item.planted", itemId: item.id, planted: false })}>{ROUNDS.unmark}</Quiet>
                    </>
                  ) : (
                    <Big size="large" onClick={() => void act({ step: "item.planted", itemId: item.id, planted: true })}>
                      {ROUNDS.mark}
                    </Big>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ))}
    </section>
  );
}

function Words({ f }: { f: Facts }) {
  return (
    <Page title="The couple are saying their words" lead="Stay on your spot and listen. When they have finished, everyone plants together.">
      {f.offline ? <OfflineLine /> : null}
    </Page>
  );
}

export default function GuestDay() {
  const f = useGuestFacts();
  switch (f.day.phase) {
    case "speech":
      return <Speech f={f} />;
    case "words":
      // a planting day has no words step: it goes straight to planting
      return f.w.land ? <Planting f={f} /> : <Words f={f} />;
    case "planting":
      return <Planting f={f} />;
    case "done":
      return <Done f={f} />;
    default:
      return <Before f={f} />;
  }
}
