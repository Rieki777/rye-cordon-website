/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The living map: the land after the wedding. It says how many plantings
 * there are and how many are in the ground, shows the map as it grows, and
 * keeps a journal for each tree. A partner can write on any tree. A
 * household or guest writes only on a gift they brought. Below the map come
 * the watering rhythm, the days after (partners), the yearly round with its
 * real dates, kin and who the land is for, the plantings still to come, and
 * (for the couple, if they kept them) the first night and the two nights
 * apart, and remembrance. For the partners, and only if they turn them on,
 * come the cards for welcoming a child and learning on the land. A land
 * design reads the same, worded for its planting day. A land design is given
 * this page from its first day, before anyone is called: then it shows the
 * design as it is, counts what has been marked in the ground (`growing` on
 * the plant), and leaves out everything that needs a circle or a day.
 */

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "wouter";
import { Button, ButtonRow, Card, CanonPanel, Empty, Notice, Page, Segmented, Sheet } from "@/components/wedding/kit";
import { LandMap, MapFrame } from "@/components/wedding/map";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { SOURCES } from "@shared/wedding/canon";
import { ADDONS, KINFOLK, LAND_COPY, LIVING, STAGE_COPY } from "@shared/wedding/copy";
import type { Item, Journal, Season, Years } from "@shared/wedding/types";
import { isCare } from "@shared/wedding/dayWords";
import { ChildCards } from "./ChildCards";
import { DaysAfter } from "./DaysAfter";
import { Tellings } from "./FirstNight";
import { From } from "./Fold";
import { ForWhom, KinCard, KinNames, Remembrance } from "./KinSection";
import { LandYears } from "./LandYears";
import { landNotes } from "./photos";
import { NoteForm, NoteList } from "./Notes";
import TreePage from "./TreePage";
import { GroveLink, GrovePage } from "./Grove";
import { YearSection } from "./YearSection";
import { cap, dayPlantings, groundWords, groupLater, inGroundIds, kindsWords, monthDay, roundWords } from "./helpers";
import { unwed } from "@shared/wedding/terms";
import { roundClock } from "../circle/helpers";
import MarkPlanted from "../day/MarkPlanted";
import { TodayCard } from "@/components/wedding/today/TodayCard";
import { OnCalendar } from "./OnCalendar";

const SEASONS: { value: Season; label: string }[] = [
  { value: "spring", label: "Spring" },
  { value: "summer", label: "Summer" },
  { value: "autumn", label: "Fall" },
  { value: "winter", label: "Winter" },
];
const YEAR_OPTIONS: { value: string; label: string }[] = [
  { value: "0", label: "Now" },
  { value: "5", label: "5 years" },
  { value: "20", label: "20 years" },
  { value: "50", label: "50 years" },
  { value: "150", label: "150 years" },
];

const sectionHead = "m-0 mb-3 text-2xl font-medium";

/** The living map, or, at <base>/living/<itemId>, the page of that one tree or place. */
export default function LivingStage() {
  const { view } = useWedding();
  const { id } = useStage();
  const item = id ? view.plan.items.find((i) => i.id === id) : undefined;
  // lane GROVE: the family grove has a page of its own
  return item ? item.role === "zone" && item.grove ? <GrovePage item={item} /> : <TreePage item={item} /> : <LivingMap />;
}

function LivingMap() {
  const { view } = useWedding();
  const { href, go } = useStage();
  const plan = view.plan;
  const land = plan.kind === "land";
  const c = land ? LAND_COPY.living : STAGE_COPY.living;
  const partner = view.role === "partner";
  const dayWord = land ? "planting day" : plan.couple.together ? "day" : "wedding day";
  // a land design that has called no one has no circle and no day: just the land and its people
  const alone = land && !plan.plantingDay;

  const [season, setSeason] = useState<Season>("spring");
  const [years, setYears] = useState<Years>(0);
  const [landOpen, setLandOpen] = useState(false);
  // the evening after, what the couple came for goes first. Decided once, so marking it does not move the card from under a finger
  const [markFirst] = useState(() => partner && !alone && view.day.phase === "done" && view.day.planted.length === 0);

  const total = useMemo(() => dayPlantings(plan.items), [plan.items]);
  const planted = useMemo(() => inGroundIds(plan, view.day.planted), [plan, view.day.planted]);
  const groundSet = useMemo(() => new Set(planted), [planted]);
  const inGround = total.filter((i) => groundSet.has(i.id)).length;
  // care after a birth is asked of the circle, not planted: it has its own card there, and is no planting
  const later = useMemo(() => groupLater(plan.items.filter((i) => !isCare(i)), roundClock(view)), [plan.items, view]);
  const itemById = useMemo(() => new Map(plan.items.map((i) => [i.id, i])), [plan.items]);

  const noteCounts = new Map<string, number>();
  for (const j of view.after.journal) if (j.itemId) noteCounts.set(j.itemId, (noteCounts.get(j.itemId) ?? 0) + 1);
  const withNotes = plan.items.filter((i) => noteCounts.has(i.id));
  const mineClaims = view.circle.claims.filter((cl) => cl.mine && !cl.pending);
  const myItems = Array.from(new Set(mineClaims.map((cl) => cl.itemId)))
    .map((id) => itemById.get(id))
    .filter((i): i is Item => !!i);
  const generalNotes = landNotes(view.after.journal);

  const before = view.day.phase === "before";
  // plantings count only what grows; a pond, a house or an owl box is a place, and is done rather than planted
  const all = kindsWords(total);
  const groundNow = groundWords(total, groundSet);
  const headline = alone
    ? `${all} in the design. ${groundNow ? `${cap(groundNow)}.` : "None is in the ground yet."}`
    : before && inGround === 0
      ? `${all} ${total.length === 1 ? "waits" : "wait"} for the ${dayWord}.`
      : `${all} on the ${dayWord}. ${groundNow ? `${cap(groundNow)}.` : "None is in the ground yet."}`;

  // the first night and the two nights apart are the books' wedding rite, so a land design never shows them
  const twoNights = partner && !land && view.couple?.addons["two-nights"] ? ADDONS["two-nights"] : undefined;
  const firstNight = partner && !land && view.couple?.addons["first-night"] ? ADDONS["first-night"] : undefined;
  // one person designing alone keeps it with "my" design
  const keepLabel = land ? "Keep this with your design" : unwed(plan, "Keep this with your wedding");

  const toDesign = partner ? (
    <ButtonRow>
      <Button variant="outline" href={href("design")}>
        Open the design
      </Button>
    </ButtonRow>
  ) : null;

  return (
    <Page wide title={c.title} lead={land && !partner ? LAND_COPY.living.leadCircle : unwed(plan, c.lead)} hand={c.hand}>
      <div className="flex flex-col gap-10">
        {markFirst ? <MarkPlanted /> : null}
        {/* lane NUDGE: one thing to consider today, partners only */}
        <TodayCard companions={false} />
        {/* lane FINAL2: a land design with no Gatherings stage yet keeps its gatherings here, to see, change or remove */}
        <OnCalendar />
        <section aria-labelledby="live-map">
          <h2 id="live-map" className="sr-only">
            The map
          </h2>
          <p className="m-0 text-[1.7rem] font-medium leading-tight">{headline}</p>
          {alone ? (
            <p className="m-0 mt-2" style={{ color: "var(--wr-soft)" }}>
              {LAND_COPY.livingAlone.now}
            </p>
          ) : before && inGround === 0 ? (
            <p className="m-0 mt-2" style={{ color: "var(--wr-soft)" }}>
              This map comes alive after the planting. Until then it shows the land as it is designed.
            </p>
          ) : null}
          <div className="mt-4 flex flex-col gap-3">
            <Segmented label="Season" options={SEASONS} value={season} onChange={setSeason} />
            <Segmented label="Years from now" options={YEAR_OPTIONS} value={String(years)} onChange={(v) => setYears(Number(v) as Years)} />
          </div>
          <div className="mt-4">
            <MapFrame plan={plan}>
              <LandMap
                plan={plan}
                season={season}
                years={years}
                planted={planted}
                calloutAction={(id) => ({ label: "Open its page", run: () => go("living", id) })}
                label={`The land from above, ${all} on it. ${groundNow ? `${cap(groundNow)}.` : "None is in the ground yet."} Tap a tree to open its page.`}
              />
            </MapFrame>
          </div>
        </section>

        {partner && !alone && !markFirst ? <MarkPlanted /> : null}

        <section aria-labelledby="live-journal">
          <h2 id="live-journal" className={sectionHead}>
            The trees and their journals
          </h2>
          <p className="m-0 mb-3" style={{ color: "var(--wr-soft)" }}>
            {alone ? LAND_COPY.livingAlone.pages : "Each tree has a page of its own: who brought it, a photo for each year, and its notes. Tap one to open it."}
          </p>
          {withNotes.length === 0 ? <Empty>No tree has a note yet.</Empty> : <ItemButtons items={withNotes} counts={noteCounts} ground={land ? groundSet : undefined} hrefOf={(i) => href("living", i.id)} label="Trees with notes" />}
          {!partner && myItems.length > 0 ? (
            <div className="mt-5">
              {/* before the day nothing has been brought yet */}
              <h3 className="m-0 mb-2 text-lg font-medium">{before ? "What you are bringing" : "What you brought"}</h3>
              <ItemButtons items={myItems} counts={noteCounts} hrefOf={(i) => href("living", i.id)} label={land ? (before ? "What you are bringing" : "What you brought") : "Your gifts"} />
            </div>
          ) : null}
          {partner ? (
            <details className="mt-5" open={alone && withNotes.length === 0 && total.length > 0}>
              <summary className="min-h-[44px] cursor-pointer py-2 font-medium">{alone ? LAND_COPY.livingAlone.every : "Every planting, to write a first note or add a first photo"}</summary>
              <ItemButtons items={total} counts={noteCounts} ground={land ? groundSet : undefined} hrefOf={(i) => href("living", i.id)} label="Every planting" />
            </details>
          ) : null}
          {partner || generalNotes.length > 0 ? (
            <ButtonRow>
              <Button variant="outline" onClick={() => setLandOpen(true)}>
                Notes for the whole land{generalNotes.length ? ` (${generalNotes.length})` : ""}
              </Button>
            </ButtonRow>
          ) : null}
        </section>

        <GroveLink />

        <LandYears notes={view.after.journal} land={land} partner={partner} />

        <section aria-labelledby="live-water">
          <h2 id="live-water" className={sectionHead}>
            The first two summers
          </h2>
          <Notice tone="good" title={false}>
            <p>{LIVING.watering}</p>
          </Notice>
        </section>

        {partner ? <DaysAfter /> : null}

        {partner ? <ChildCards /> : null}

        <section aria-labelledby="live-round">
          <h2 id="live-round" className={sectionHead}>
            Coming around again
          </h2>
          <div className="flex flex-col gap-3">
            <Card tone="gold">
              <h3 className="m-0 text-lg font-medium">My Family Day: {monthDay(plan.settings.familyDay)}</h3>
              <KinNames />
              <p className="m-0 mt-2">{land ? LIVING.familyDayLand : LIVING.familyDay}</p>
              <div className="mt-2">
                <From lines={[SOURCES.familyDay]} />
              </div>
            </Card>
            <YearSection />
            {partner ? <KinCard /> : null}
            <ForWhom />
            {later.length === 0 ? (
              <Card>
                <h3 className="m-0 mb-2 text-lg font-medium">Plantings still to come</h3>
                <p className="m-0">Nothing is waiting for a later season.</p>
                {toDesign}
              </Card>
            ) : (
              // a whole design has dozens, so the list waits behind its count
              <details className="wr-fold !mt-0" data-later>
                <summary>
                  <h3 className="m-0 text-lg font-medium">Plantings still to come: {kindsWords(later.flatMap((g) => g.items))}</h3>
                  <ChevronDown aria-hidden="true" />
                </summary>
                <div className="pb-4">
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {later.map((g) => (
                      <li key={g.round}>
                        <p className="m-0 font-medium">
                          {g.round}
                          <span className="wr-hint">
                            {": "}
                            {roundWords(g)}
                          </span>
                        </p>
                        <ul className="m-0 list-disc pl-5">
                          {g.items.map((i) => (
                            <li key={i.id}>
                              {i.label}
                              {i.qty > 1 ? ` (${i.qty})` : ""}
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                  {toDesign}
                </div>
              </details>
            )}
          </div>
        </section>

        {twoNights ? (
          <details className="wr-card">
            <summary className="min-h-[44px] cursor-pointer py-2 text-lg font-medium">{twoNights.title}</summary>
            <div className="flex flex-col gap-3 pt-2">
              <p className="m-0">{twoNights.ours}</p>
              <div>
                <p className="wr-label m-0">A way to try it</p>
                <p className="m-0 mt-1">{twoNights.practice}</p>
              </div>
              <CanonPanel panel={twoNights.canon} />
            </div>
          </details>
        ) : null}

        {firstNight ? (
          <details className="wr-card">
            <summary className="min-h-[44px] cursor-pointer py-2 text-lg font-medium">{firstNight.title}</summary>
            <div className="flex flex-col gap-3 pt-2">
              <p className="m-0">{firstNight.ours}</p>
              <Tellings />
              <CanonPanel panel={firstNight.canon} />
            </div>
          </details>
        ) : null}

        {partner ? <Remembrance keepLabel={keepLabel} /> : null}
      </div>

      <LandJournal open={landOpen} onClose={() => setLandOpen(false)} notes={generalNotes} />
    </Page>
  );
}

/* ---------------- a list of trees you can tap ---------------- */

function ItemButtons({ items, counts, ground, hrefOf, label }: { items: Item[]; counts: Map<string, number>; ground?: Set<string>; hrefOf: (i: Item) => string; label: string }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((i) => {
        const n = counts.get(i.id) ?? 0;
        return (
          <li key={i.id}>
            <Link href={hrefOf(i)} className="wr-card flex min-h-[48px] w-full items-center justify-between gap-3 text-left no-underline" style={{ color: "inherit" }}>
              <span>{i.label}</span>
              {n > 0 || ground?.has(i.id) ? (
                <span className="wr-hint">{[ground?.has(i.id) ? "in the ground" : "", n > 0 ? (n === 1 ? "1 note" : `${n} notes`) : ""].filter(Boolean).join(", ")}</span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------- the whole land's journal ---------------- */

function LandJournal({ open, onClose, notes }: { open: boolean; onClose: () => void; notes: Journal[] }) {
  const { view } = useWedding();
  const partner = view.role === "partner";
  return (
    <Sheet open={open} onClose={onClose} title="The whole land">
      {open ? (
        <div className="flex flex-col gap-4">
          <NoteList notes={notes} />
          {partner ? <NoteForm guest={false} /> : null}
        </div>
      ) : null}
    </Sheet>
  );
}
