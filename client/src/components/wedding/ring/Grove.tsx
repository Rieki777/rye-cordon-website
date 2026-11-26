/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Lane GROVE: the family grove on the living map. Its own page (reached from
 * the map and from Living on it) shows the family tree at the heart, the trees
 * that stand around it, the gatherings held there, and for the partners: a
 * tree for a birth, a tree in remembrance, speaking with those who have gone,
 * and their kin. A remembrance is shown only to the partners; to everyone else
 * those are ordinary trees. Also here: the card that leads to the grove, the
 * names written at the family tree, a child's private pins, the spot picker,
 * and what the forty-day welcome grows.
 */

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { Button, ButtonRow, Card, Check, Empty, Field, Segmented, Select, Sheet, TextArea, cap } from "@/components/wedding/kit";
import LandMap, { MapFrame } from "@/components/wedding/map";
import { SpotRing } from "@/components/wedding/map/grove";
import { clientToLand } from "@/components/wedding/map/view";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { GROVE, KINFOLK, REMEMBRANCE } from "@shared/wedding/copy";
import {
  atGrove,
  birthGatheringNote,
  birthGatheringTitle,
  birthTreeItem,
  birthTreeLabel,
  familyTreeOf,
  groveOf,
  groveTrees,
  inGrove,
  isChildTree,
  isNamesNote,
  namesText,
  nextGroveSpot,
  pinsFor,
  readNames,
  remembranceGatheringTitle,
  remembranceTreeItem,
  saplingItems,
} from "@shared/wedding/grove";
import { remembranceText } from "@shared/wedding/remembrance";
import { designingAlone, namingKind } from "@shared/wedding/terms";
import { LIMITS, type Item, type Journal, type Plan, type Point } from "@shared/wedding/types";
import { From } from "./Fold";
import { GatheringForm } from "./GatheringForm";
import { dayWords, treeName } from "./helpers";

const heading = "m-0 mb-3 text-2xl font-medium";
const soft = { color: "var(--wr-soft)" } as const;
const box = "overflow-hidden rounded-2xl border-[1.5px] border-[var(--wr-line-strong)]";

/** A gathering is for a circle: a land design has one only once it has called a planting day. */
const hasCircle = (plan: Pick<Plan, "kind" | "plantingDay">) => !(plan.kind === "land" && !plan.plantingDay);

/** The size of a spot's gold ring on this land, in meters. */
const ringSize = (plan: Pick<Plan, "land">) => Math.max(0.5, (Math.max(plan.land.widthM, plan.land.depthM) / 100) * 1.1);

/* ---------------- the spot picker ---------------- */

/**
 * The land from above with a gold ring on a spot. Given `onPick`, a tap on the map moves the ring there, and so
 * does the keyboard: the map takes the focus, the arrow keys move a dark ring (Shift for bigger steps), and Enter
 * places the spot there. "Place it at the center of the view" places it where the zoomed map is looking.
 */
export function SpotMap({ plan, at, onPick, focus, label, pins, extra }: { plan: Plan; at: Point | null; onPick?: (p: Point) => void; focus?: { at: Point; radiusM: number }; label: string; pins?: { id: string; at: Point; label?: string }[]; extra?: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const hintId = `spot-keys-${useId().replace(/:/g, "")}`;
  const [cursor, setCursor] = useState<Point | null>(null);
  const [keyed, setKeyed] = useState(false);
  const [said, setSaid] = useState("");
  const W = plan.land.widthM;
  const D = plan.land.depthM;
  const inLand = (p: Point): Point => ({ x: Math.min(W, Math.max(0, p.x)), y: Math.min(D, Math.max(0, p.y)) });
  /** the land under the middle of what the map shows now, zoomed or not */
  const viewCenter = (): Point => {
    const el = wrap.current;
    const svg = el?.querySelector<SVGSVGElement>("svg.wr-map");
    if (!el || !svg) return { x: W / 2, y: D / 2 };
    const r = el.getBoundingClientRect();
    return inLand(clientToLand(svg, r.left + r.width / 2, r.top + r.height / 2));
  };
  // a new spot from a tap moves the keyboard's ring along with it
  useEffect(() => {
    if (at) setCursor(at);
  }, [at]);
  const place = (p: Point) => {
    onPick?.(p);
    setSaid(GROVE.spot.placed);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onPick || e.target !== e.currentTarget) return;
    const step = Math.max(0.5, Math.max(W, D) / 50) * (e.shiftKey ? 5 : 1);
    const from = cursor ?? at ?? viewCenter();
    const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (move[e.key]) {
      e.preventDefault();
      const [dx, dy] = move[e.key];
      setCursor(inLand({ x: from.x + dx * step, y: from.y + dy * step }));
      setKeyed(true);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      place(from);
      setCursor(from);
    }
  };
  const r = ringSize(plan);
  const map = (
      <LandMap
        plan={plan}
        season="summer"
        years={0}
        onLand={onPick}
        focus={focus}
        callout={false}
        pins={pins?.map((p) => ({ ...p, kind: "place" as const }))}
        label={label}
      >
        {extra}
        {at ? <SpotRing x={at.x} y={at.y} r={r} /> : null}
        {onPick && keyed && cursor ? (
          <g pointerEvents="none" data-key-ring>
            <circle cx={cursor.x} cy={cursor.y} r={r * 1.5} fill="none" stroke="#fffaf0" strokeWidth={r * 0.55} strokeOpacity={0.85} />
            <circle cx={cursor.x} cy={cursor.y} r={r * 1.5} fill="none" stroke="#1F4A4A" strokeWidth={r * 0.28} />
          </g>
        ) : null}
      </LandMap>
  );
  if (!onPick) {
    return (
      <div className={box} data-spot-map>
        {map}
      </div>
    );
  }
  // a map to tap on can be zoomed, so a spot on a hectare can be found with a finger
  return (
    <div className="flex flex-col gap-2">
      <div
        ref={wrap}
        className={`${box} focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1F4A4A]`}
        data-spot-map
        tabIndex={0}
        role="group"
        aria-label={label}
        aria-describedby={hintId}
        onKeyDown={onKey}
        onFocus={(e) => {
          if (e.target === e.currentTarget && !cursor) setCursor(at ?? viewCenter());
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyed(false);
        }}
      >
        {focus ? map : <MapFrame plan={plan}>{map}</MapFrame>}
      </div>
      <p id={hintId} className="wr-hint m-0">
        {GROVE.spot.keys}
      </p>
      <div>
        <Button variant="quiet" onClick={() => place(viewCenter())}>
          {GROVE.spot.center}
        </Button>
      </div>
      <p className="wr-hint m-0" role="status">
        {said}
      </p>
    </div>
  );
}

/** Where the grove is on the map, a little wider than itself. */
const groveFocus = (g: Item | undefined) => (g?.at && g.area ? { at: g.at, radiusM: Math.max(g.area.w, g.area.h) * 0.85 + 2 } : undefined);

/* ---------------- a tree for a birth, a tree in remembrance ---------------- */

const NEW = "";

/**
 * The whole of standing a tree for a birth or in remembrance: what it is, where
 * it stands (the grove's next free spot by default, or anywhere by a tap), and
 * then a gathering the circle can be asked to.
 */
export function TreeFlow({ kind, onDone }: { kind: "birth" | "remember"; onDone: () => void }) {
  const { view, act, busy, error } = useWedding();
  const { href } = useStage();
  const plan = view.plan;
  const grove = groveOf(plan);
  const next = nextGroveSpot(plan);
  const children = plan.items.filter((i) => isChildTree(i) && i.at);
  const [which, setWhich] = useState(NEW);
  const [name, setName] = useState("");
  const [words, setWords] = useState("");
  const [where, setWhere] = useState<"grove" | "else">(next ? "grove" : "else");
  const [spot, setSpot] = useState<Point | null>(null);
  const [placenta, setPlacenta] = useState(false);
  const [made, setMade] = useState<{ id: string; name: string } | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const c = kind === "birth" ? GROVE.birth : GROVE.remember;
  const linking = kind === "birth" && which !== NEW;
  const at = where === "grove" && next ? next : spot;
  const ready = linking || (!!at && (kind === "birth" || !!name.trim()));
  const circle = hasCircle(plan);

  async function stand(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    if (linking) {
      const t = children.find((i) => i.id === which);
      return setMade({ id: which, name: t?.childName?.trim() ?? "" });
    }
    if (!at) return;
    const item = kind === "birth" ? birthTreeItem(plan, at, name) : remembranceTreeItem(plan, at);
    const r = await act({ step: "item.add", item });
    if (!r?.id) return;
    // the name and the words are a private note on the tree: nobody but the partners is ever sent them
    if (kind === "remember") await act({ step: "journal.add", itemId: r.id, private: true, text: remembranceText(name, words) });
    setMade({ id: r.id, name: kind === "birth" ? name.trim() : "" });
  }

  // once the tree stands, focus moves to the new state's first control, never the page body
  const madeBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (made) madeBox.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [made]);

  if (made) {
    return (
      <div className="flex flex-col gap-3" data-tree-flow={kind} data-made={made.id} ref={madeBox}>
        <p className="m-0 font-medium" role="status">
          {c.made}
        </p>
        <ButtonRow className="!mt-0">
          <Button variant="outline" href={href("living", made.id)}>
            {GROVE.page.open}
          </Button>
        </ButtonRow>
        <h3 className="m-0 mt-2 text-lg font-medium">{GROVE.gathering.ask}</h3>
        {circle ? (
          added ? (
            <>
              <p className="m-0" role="status" data-gathering-added>
                {added} {GROVE.gathering.added}
              </p>
              <ButtonRow className="!mt-0">
                <Button variant="outline" onClick={onDone}>
                  {GROVE.pins.done}
                </Button>
              </ButtonRow>
            </>
          ) : (
            <>
              <p className="m-0" style={soft}>
                {GROVE.gathering.askHint}
              </p>
              {kind === "remember" ? (
                <p className="m-0" style={soft}>
                  {GROVE.remember.titleHint}
                </p>
              ) : null}
              <GatheringForm
                initial={{
                  title: kind === "birth" ? birthGatheringTitle(made.name) : remembranceGatheringTitle(),
                  where: GROVE.where,
                  note: kind === "birth" ? birthGatheringNote(placenta) : GROVE.remember.note,
                }}
                busy={busy}
                submitLabel={GROVE.gathering.add}
                onSave={async (v) => {
                  const done = await act({ step: "gathering.add", date: v.date, title: v.title, ...(v.time ? { time: v.time } : {}), ...(v.where ? { where: v.where } : {}), ...(v.note ? { note: v.note } : {}) });
                  if (done) setAdded(v.title);
                  return !!done;
                }}
              />
              <ButtonRow className="!mt-0">
                <Button variant="quiet" onClick={onDone}>
                  {GROVE.gathering.skip}
                </Button>
              </ButtonRow>
            </>
          )
        ) : (
          <>
            <p className="m-0" style={soft}>
              {GROVE.gathering.noCircle}
            </p>
            <ButtonRow className="!mt-0">
              <Button variant="outline" onClick={onDone}>
                {GROVE.pins.done}
              </Button>
            </ButtonRow>
          </>
        )}
        {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
      </div>
    );
  }

  return (
    <form onSubmit={stand} className="flex flex-col gap-3" data-tree-flow={kind}>
      <p className="m-0">{c.lead}</p>
      {kind === "remember" ? (
        <>
          <p className="m-0">{GROVE.remember.gentle}</p>
          <p className="m-0 font-medium">{REMEMBRANCE.law}</p>
        </>
      ) : null}
      <p className="m-0" style={soft}>
        {c.books}
      </p>
      <From lines={c.source} />

      {kind === "birth" && children.length ? (
        <Select label={GROVE.birth.which} value={which} onChange={(e) => setWhich(e.target.value)} options={[{ value: NEW, label: GROVE.birth.newTree }, ...children.map((t) => ({ value: t.id, label: treeName(t, namingKind(plan)) }))]} />
      ) : null}

      {kind === "birth" && !linking ? <Field label={GROVE.birth.nameLabel} hint={GROVE.birth.nameHint} maxLength={LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} /> : null}
      {kind === "remember" ? (
        <>
          <Field label={REMEMBRANCE.nameLabel} hint={GROVE.remember.nameHint} maxLength={LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} required />
          <TextArea label={REMEMBRANCE.wordsLabel} rows={2} maxLength={LIMITS.note - LIMITS.name - 24} value={words} onChange={(e) => setWords(e.target.value)} />
        </>
      ) : null}

      {!linking ? (
        <div className="flex flex-col gap-2">
          {next ? (
            <Segmented
              label={GROVE.spot.label}
              options={[
                { value: "grove", label: GROVE.spot.inGrove },
                { value: "else", label: GROVE.spot.elsewhere },
              ]}
              value={where}
              onChange={(v) => setWhere(v as "grove" | "else")}
            />
          ) : (
            <p className="m-0" style={soft}>
              {grove ? GROVE.spot.full : GROVE.spot.noGrove}
            </p>
          )}
          <p className="wr-hint m-0">{where === "grove" && next ? GROVE.spot.inGroveHint : spot ? GROVE.spot.picked : GROVE.spot.elsewhereHint}</p>
          <SpotMap plan={plan} at={at} onPick={where === "grove" && next ? undefined : (p) => setSpot(p)} focus={where === "grove" && next ? groveFocus(grove) : undefined} label={GROVE.spot.map} />
        </div>
      ) : null}

      {kind === "birth" ? (
        <div className="flex flex-col gap-1" data-placenta>
          <p className="m-0">{GROVE.birth.placenta}</p>
          <p className="wr-hint m-0">{GROVE.birth.care}</p>
          <Check label={GROVE.birth.placentaLabel} checked={placenta} onChange={(e) => setPlacenta(e.target.checked)} />
        </div>
      ) : null}

      <ButtonRow className="!mt-0">
        <Button type="submit" disabled={busy || !ready}>
          {c.make}
        </Button>
      </ButtonRow>
      {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
    </form>
  );
}

/** A button that opens the flow for a birth or a remembrance in a sheet. Partners only. */
export function TreeFlowButton({ kind, variant = "outline" }: { kind: "birth" | "remember"; variant?: "outline" | "solid" | "quiet" }) {
  const { view } = useWedding();
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  if (view.role !== "partner") return null;
  const c = kind === "birth" ? GROVE.birth : GROVE.remember;
  return (
    <>
      <Button variant={variant} sentence onClick={() => (setRound((n) => n + 1), setOpen(true))} data-open-flow={kind}>
        {c.button}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={c.title}>
        {open ? <TreeFlow key={round} kind={kind} onDone={() => setOpen(false)} /> : null}
      </Sheet>
    </>
  );
}

/* ---------------- speaking with those who have gone ---------------- */

/** Their names said aloud, and said to the children. Nothing on the card is kept. */
export function SpeakCard() {
  const { view } = useWedding();
  if (view.role !== "partner") return null;
  const kin = view.after.kin ?? [];
  return (
    <Card as="section" aria-labelledby="grove-speak" data-speak>
      <h2 id="grove-speak" className="m-0 text-xl font-medium">
        {GROVE.speak.title}
      </h2>
      <p className="m-0 mt-2">{GROVE.speak.text}</p>
      {kin.length ? (
        <>
          <p className="wr-label m-0 mt-3">{GROVE.speak.kin}</p>
          <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
            {kin.map((k) => (
              <li key={k.id} className="text-lg font-medium">
                {k.name}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="m-0 mt-2" style={soft}>
          {GROVE.speak.noKin}
        </p>
      )}
      <p className="wr-hint m-0 mt-3">{GROVE.speak.nothing}</p>
      <div className="mt-2">
        <From lines={GROVE.speak.source} />
      </div>
    </Card>
  );
}

/* ---------------- the grove's own page ---------------- */

export function GrovePage({ item }: { item: Item }) {
  const { view } = useWedding();
  const { href, go } = useStage();
  const plan = view.plan;
  const partner = view.role === "partner";
  const land = plan.kind === "land";
  const heart = familyTreeOf(plan, item);
  const trees = groveTrees(plan, item);
  const next = nextGroveSpot(plan);
  const kind = namingKind(plan);
  const gatherings = view.circle.gatherings.filter(atGrove).sort((a, b) => a.date.localeCompare(b.date));
  const back = land ? "Back to Living on it" : "Back to the living map";
  const kin = partner ? (view.after.kin ?? []) : [];
  const tag = (t: Item): string => {
    if (partner && t.remembrance) return GROVE.page.inRemembrance;
    if (t.childName?.trim()) return `${GROVE.page.forChild} ${t.childName.trim()}`;
    if (t.role === "child-tree") return GROVE.page.forAChild;
    return "";
  };
  return (
    <div className="wr wr-page wr-page-wide" data-grove-page={item.id}>
      <header className="wr-page-head">
        <p className="wr-eyebrow">
          <Link href={href("living")} className="inline-flex min-h-[44px] items-center underline">
            {back}
          </Link>
        </p>
        <h1 className="wr-title">{GROVE.name}</h1>
        <p className="wr-lead">{GROVE.page.lead}</p>
        <p className="m-0 mt-2" style={soft}>
          {GROVE.page.books}
        </p>
        <div className="mt-1">
          <From lines={GROVE.page.source} />
        </div>
        <div className="mt-4 max-w-[520px]">
          <div className={box} data-grove-map>
            <LandMap
              plan={plan}
              season="summer"
              years={5}
              focus={groveFocus(item)}
              calloutAction={(id) => (id === item.id ? null : { label: GROVE.page.open, run: () => go("living", id) })}
              label={GROVE.page.map}
            >
              {partner && next ? <SpotRing x={next.x} y={next.y} r={ringSize(plan)} /> : null}
            </LandMap>
          </div>
        </div>
      </header>

      <div className="flex flex-col gap-10">
        <section aria-labelledby="grove-heart">
          <h2 id="grove-heart" className={heading}>
            {GROVE.page.center}
          </h2>
          {heart ? (
            <Link href={href("living", heart.id)} className="wr-card flex min-h-[48px] w-full items-center justify-between gap-3 no-underline" style={{ color: "inherit" }}>
              <span className="font-medium">{cap(treeName(heart, kind))}</span>
              <span className="wr-hint">{GROVE.page.open}</span>
            </Link>
          ) : (
            <Empty>{GROVE.page.noFamilyTree}</Empty>
          )}
        </section>

        <section aria-labelledby="grove-trees">
          <h2 id="grove-trees" className={heading}>
            {GROVE.page.trees}
          </h2>
          {trees.length ? (
            <ul aria-label={GROVE.page.trees} className="m-0 flex list-none flex-col gap-2 p-0">
              {trees.map((t) => (
                <li key={t.id}>
                  <Link href={href("living", t.id)} className="wr-card flex min-h-[48px] w-full items-center justify-between gap-3 no-underline" style={{ color: "inherit" }} data-grove-tree={t.id}>
                    <span>{cap(t.label?.trim() || treeName(t, kind))}</span>
                    {tag(t) ? <span className="wr-hint">{tag(t)}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{GROVE.page.none}</Empty>
          )}
          {partner ? (
            <ButtonRow>
              <TreeFlowButton kind="birth" />
              <TreeFlowButton kind="remember" />
            </ButtonRow>
          ) : null}
        </section>

        <section aria-labelledby="grove-gatherings">
          <h2 id="grove-gatherings" className={heading}>
            {GROVE.page.gatherings}
          </h2>
          {gatherings.length ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {gatherings.map((g) => (
                <li key={g.id} className="wr-card" data-grove-gathering={g.id}>
                  <p className="m-0 font-medium">{g.title}</p>
                  <p className="wr-hint m-0">
                    {dayWords(g.date)}
                    {g.time ? `, ${g.time}` : ""}
                  </p>
                  {g.note ? <p className="m-0 mt-1 whitespace-pre-wrap">{g.note}</p> : null}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{GROVE.page.noGatherings}</Empty>
          )}
        </section>

        {partner ? <SpeakCard /> : null}

        {partner ? (
          <section aria-labelledby="grove-kin">
            <h2 id="grove-kin" className={heading}>
              {GROVE.page.kin}
            </h2>
            {kin.length ? (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {kin.map((k) => (
                  <li key={k.id}>
                    <span className="font-medium">{k.name}</span>
                    {k.note ? <span className="wr-hint">{`, ${k.note}`}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0" style={soft}>
                {GROVE.page.kinNone(designingAlone(plan) ? KINFOLK.alone.title : KINFOLK.title, land ? "Living on it" : "The living map")}
              </p>
            )}
          </section>
        ) : null}

        <ButtonRow>
          <Button variant="outline" href={href("living")}>
            {back}
          </Button>
        </ButtonRow>
      </div>
    </div>
  );
}

/** The card on Living on it that leads to the grove. A partner with no grove is told where to place one. */
export function GroveLink() {
  const { view } = useWedding();
  const { href } = useStage();
  const grove = groveOf(view.plan);
  const partner = view.role === "partner";
  if (!grove && !partner) return null;
  return (
    <Card tone="gold" as="section" aria-labelledby="grove-link" data-grove-link>
      <h2 id="grove-link" className="m-0 text-2xl font-medium">
        {GROVE.name}
      </h2>
      <p className="m-0 mt-1">{grove ? GROVE.link.text : GROVE.link.none}</p>
      <ButtonRow className="!mt-3">
        {grove ? (
          <Button variant="outline" sentence href={href("living", grove.id)}>
            {GROVE.link.open}
          </Button>
        ) : (
          <Button variant="outline" href={href("design")}>
            {GROVE.link.openDesign}
          </Button>
        )}
        {partner && grove ? <TreeFlowButton kind="birth" variant="quiet" /> : null}
        {partner && grove ? <TreeFlowButton kind="remember" variant="quiet" /> : null}
      </ButtonRow>
    </Card>
  );
}

/** On a tree's page: a line that says it stands in the family grove, with the way there. */
export function InTheGrove({ item }: { item: Item }) {
  const { view } = useWedding();
  const { href } = useStage();
  const grove = groveOf(view.plan);
  if (!grove || !inGrove(grove, item.at) || item.id === grove.id) return null;
  return (
    <p className="m-0 mt-2">
      <Link href={href("living", grove.id)} className="inline-flex min-h-[44px] items-center underline">
        {`It stands in ${GROVE.label}`}
      </Link>
    </p>
  );
}

/* ---------------- the names written at the family tree ---------------- */

/** Beside "We spoke our names here": the names, written down if the family wishes. A private note on the tree, partners only. */
export function NamesWritten({ itemId }: { itemId: string }) {
  const { view, act, busy, error } = useWedding();
  const alone = designingAlone(view.plan);
  const c = alone ? { ...GROVE.names, ...GROVE.names.alone } : GROVE.names;
  const kept = view.after.journal.filter((j) => j.itemId === itemId && isNamesNote(j));
  const last = kept[kept.length - 1];
  const now = last ? readNames(last.text) : { own: "", children: "" };
  const [editing, setEditing] = useState(false);
  const [own, setOwn] = useState(now.own);
  const [kids, setKids] = useState(now.children);
  const [said, setSaid] = useState(false);
  if (view.role !== "partner") return null;
  const form = !last || editing;

  async function keep(e: FormEvent) {
    e.preventDefault();
    if (!own.trim() && !kids.trim()) return;
    const done = await act({ step: "journal.add", itemId, private: true, text: namesText(own, kids) });
    if (!done) return;
    // one telling of the names: a change replaces what was kept
    for (const n of kept) await act({ step: "journal.remove", id: n.id });
    setEditing(false);
    setSaid(true);
  }

  return (
    <Card as="section" aria-labelledby="names-written" data-names-written>
      <h3 id="names-written" className="m-0 text-lg font-medium">
        {c.title}
      </h3>
      <p className="wr-hint m-0 mt-1">{c.hint}</p>
      {last && !form ? (
        <div className="mt-2">
          {now.own ? (
            <p className="m-0">
              <span className="wr-label">{c.own}: </span>
              <span className="font-medium">{now.own}</span>
            </p>
          ) : null}
          {now.children ? (
            <p className="m-0">
              <span className="wr-label">{c.children}: </span>
              <span className="font-medium">{now.children}</span>
            </p>
          ) : null}
          {said ? (
            <p className="m-0 mt-1" role="status">
              {c.kept}
            </p>
          ) : null}
          <ButtonRow className="!mt-2">
            <Button variant="quiet" disabled={busy} onClick={() => (setOwn(now.own), setKids(now.children), setSaid(false), setEditing(true))}>
              {c.change}
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => void Promise.all(kept.map((n) => act({ step: "journal.remove", id: n.id })))}>
              {c.remove}
            </Button>
          </ButtonRow>
        </div>
      ) : (
        <form onSubmit={keep} className="mt-2">
          <Field label={c.ownLabel} maxLength={160} value={own} onChange={(e) => setOwn(e.target.value)} />
          <Field label={c.childrenLabel} maxLength={300} value={kids} onChange={(e) => setKids(e.target.value)} />
          <ButtonRow>
            <Button type="submit" variant="outline" sentence disabled={busy || (!own.trim() && !kids.trim())}>
              {c.keep}
            </Button>
          </ButtonRow>
          {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
        </form>
      )}
    </Card>
  );
}

/* ---------------- a child's private pins ---------------- */

/** The short word on a pin, from the note it keeps. */
export function pinWord(n: Pick<Journal, "text">, prefixes: { cot: string; play: string; birth: string }): string {
  if (n.text.startsWith(prefixes.cot)) return GROVE.pins.cot;
  if (n.text.startsWith(prefixes.play)) return GROVE.pins.play;
  if (n.text.startsWith(prefixes.birth)) return GROVE.pins.birth;
  return "";
}

/** A sheet with the whole land, where one tap marks a spot. */
export function PinSheet({ open, title, at, onPick, onClose }: { open: boolean; title: string; at: Point | null; onPick: (p: Point) => void; onClose: () => void }) {
  const { view } = useWedding();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open ? (
        <div className="flex flex-col gap-3" data-pin-sheet>
          <p className="m-0">{GROVE.pins.pick}</p>
          <SpotMap plan={view.plan} at={at} onPick={onPick} label={GROVE.pins.pick} />
          <ButtonRow className="!mt-0">
            <Button variant="outline" onClick={onClose}>
              {GROVE.pins.done}
            </Button>
          </ButtonRow>
        </div>
      ) : null}
    </Sheet>
  );
}

/** On a child's tree page: its welcome places and place of birth, pinned on the map. Partners only. */
export function ChildPins({ item, prefixes }: { item: Item; prefixes: { cot: string; play: string; birth: string } }) {
  const { view } = useWedding();
  if (view.role !== "partner") return null;
  const pins = pinsFor(view.after.journal, item.id);
  if (!pins.length) return null;
  const plan = view.plan;
  return (
    <section aria-labelledby="tree-pins" data-child-pins>
      <h2 id="tree-pins" className={heading}>
        {GROVE.pins.title}
      </h2>
      <p className="m-0 mb-3" style={soft}>
        {GROVE.pins.private}
      </p>
      <div className="max-w-[520px]">
        <SpotMap
          plan={plan}
          at={item.at ?? null}
          pins={pins.map((p) => ({ id: p.id, at: p.at!, label: pinWord(p, prefixes) }))}
          label={`${GROVE.pins.title}. ${pins.map((p) => pinWord(p, prefixes)).filter(Boolean).join(", ")}.`}
        />
      </div>
      <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
        {pins.map((p) => (
          <li key={p.id} className="wr-card" data-pin={p.id}>
            <p className="wr-label m-0">{pinWord(p, prefixes)}</p>
            <p className="m-0 whitespace-pre-wrap">{p.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------- what the forty-day welcome grows ---------------- */

/** Saplings for the child's orchard, opened in one tap, and a place for the child's name. Partners only. */
export function WelcomeGrows() {
  const { view, act, busy, error } = useWedding();
  const plan = view.plan;
  const children = plan.items.filter((i) => isChildTree(i) && i.at);
  const [opened, setOpened] = useState(false);
  const [which, setWhich] = useState(children[0]?.id ?? "");
  const [name, setName] = useState("");
  const [named, setNamed] = useState(false);
  if (view.role !== "partner") return null;
  const saplings = saplingItems(plan);
  const tree = children.find((t) => t.id === which) ?? children[0];

  async function keepName(e: FormEvent) {
    e.preventDefault();
    if (!tree || !name.trim()) return;
    const n = name.trim();
    // the label follows the name only while it is still the tree's own default
    const plain = tree.label === birthTreeLabel(tree.childName) || tree.label === birthTreeLabel();
    const done = await act({ step: "item.update", id: tree.id, patch: { childName: n, ...(plain ? { label: birthTreeLabel(n) } : {}) } });
    if (done) {
      setName("");
      setNamed(true);
    }
  }

  return (
    <div className="flex flex-col gap-4" data-welcome-grows>
      <div>
        <ButtonRow className="!mt-0">
          <Button
            variant="outline"
            sentence
            disabled={busy || opened || !saplings.length}
            onClick={async () => {
              const done = await act({ step: "item.addMany", items: saplings });
              if (done) setOpened(true);
            }}
          >
            {GROVE.welcome.saplings}
          </Button>
        </ButtonRow>
        <p className="wr-hint m-0 mt-1">{opened ? GROVE.welcome.saplingsDone : GROVE.welcome.saplingsHint}</p>
      </div>
      <div>
        <h4 className="m-0 text-base font-medium">{GROVE.welcome.name}</h4>
        <p className="m-0 mt-1">{GROVE.welcome.nameBooks}</p>
        <From lines={GROVE.welcome.source} />
        {tree ? (
          <form onSubmit={keepName} className="mt-2">
            {children.length > 1 ? <Select label={GROVE.birth.which} value={tree.id} onChange={(e) => setWhich(e.target.value)} options={children.map((t) => ({ value: t.id, label: treeName(t, namingKind(plan)) }))} /> : null}
            <Field label={GROVE.welcome.nameLabel} hint={GROVE.birth.nameHint} maxLength={LIMITS.name} value={name} onChange={(e) => (setName(e.target.value), setNamed(false))} />
            <ButtonRow>
              <Button type="submit" variant="outline" sentence disabled={busy || !name.trim()}>
                {GROVE.welcome.nameSave}
              </Button>
            </ButtonRow>
            {named ? (
              <p className="m-0" role="status">
                {GROVE.welcome.nameKept}
              </p>
            ) : null}
          </form>
        ) : (
          <p className="m-0 mt-2" style={soft}>
            {GROVE.welcome.noTree}
          </p>
        )}
      </div>
      {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
    </div>
  );
}
