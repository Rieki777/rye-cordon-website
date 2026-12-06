/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The palette: what a couple can place, grouped by what it is for. On a wide
 * screen every group is listed down the left. On a phone the groups are tabs
 * and the choices sit in one row you can swipe with a thumb. Plants come from
 * `plantsFor`, so what is offered suits the land's climate.
 */

import { useEffect, useState } from "react";
import { Button, Chip, Field, Select } from "@/components/wedding/kit";
import { LAYERS, type ItemRole, type Land } from "@shared/wedding/types";
import { type Choice, type DesignKind, type PaletteEntry, type PaletteGroup } from "./helpers";
import Glyph from "./Glyph";
import { PlantRulingChip, RulingFilter, RulingGlyph } from "./ruling";
import { PLANTS, plantById, suitsHere, type RulingId } from "@shared/wedding/plants";
import { RULING_TAG, rulingLabel, rulingName } from "@shared/wedding/ruling";

/** The ruling body of a palette choice that is one of our plants the books name. */
/**
 * "By ruling body": one group of the plants the books name for that body (the
 * ones that suit this land, or all of them when the land is not known), each
 * placed already named as a plant of its own layer.
 */
export function ruledGroups(body: RulingId, all: PaletteGroup[], land?: Land): PaletteGroup[] {
  const colors = new Map(all.flatMap((g) => g.entries).flatMap((e) => (e.choice.kind === "layer" ? [[e.choice.layer, e.color] as const] : [])));
  const entries: PaletteEntry[] = PLANTS.filter((p) => p.ruling === body && (!land || suitsHere(p, land)))
    .sort((a, b) => a.layer - b.layer || a.name.localeCompare(b.name))
    .map((p) => ({ key: `ruled:${p.id}`, name: p.name, color: colors.get(p.layer) ?? "#7a9a5a", hint: LAYERS.find((l) => l.id === p.layer)?.name, choice: { kind: "layer", role: "layer-plant", layer: p.layer, plantId: p.id } as Choice }));
  return entries.length ? [{ id: `ruled-${body}`, title: rulingLabel(body), entries }] : [];
}
const plantIdOf = (c: Choice) => (c.kind === "plant" || c.kind === "layer" ? c.plantId : undefined);

const same = (a: Choice | null, b: Choice) => {
  if (!a || a.kind !== b.kind || a.role !== b.role) return false;
  if (a.kind === "plant" && b.kind === "plant") return a.plantId === b.plantId;
  if (a.kind === "layer" && b.kind === "layer") return a.layer === b.layer && a.plantId === b.plantId;
  // lane 4: a home of one look is not a home of another, and a shape of its own is the one chosen
  if (a.kind === "place" && b.kind === "place") return (a.look ?? null) === (b.look ?? null);
  return a.kind === "gift" || a.kind === "line" || a.kind === "shape";
};


export interface PaletteProps {
  groups: PaletteGroup[];
  choice: Choice | null;
  /** a plant or a place was chosen for the tools */
  onChoose: (c: Choice) => void;
  /** a gift with no spot was chosen: it is added at once */
  onGift: (role: ItemRole) => void;
  /** "strip" for a phone, "column" for a wide screen */
  layout: "strip" | "column";
  /** kept for callers: every design now opens on the food forest */
  kind?: DesignKind;
  /** a next step asked for this group: open it (a tab on a phone) and bring it into view. `n` changes on every ask. */
  show?: { id: string; n: number } | null;
  /** show the books' ruling tag on the plants it names (a choice in the View controls) */
  ruling?: boolean;
  /** the land: "By ruling body" offers the plants of a body that suit it */
  land?: Land;
}

export default function Palette({ groups: allGroups, choice, onChoose, onGift, layout, show, ruling = false, land }: PaletteProps) {
  // every design opens on the food forest: we lean toward food that grows like a forest
  const [tab, setTab] = useState((allGroups.find((g) => g.id === "forest") ?? allGroups[0])?.id ?? "");
  const [own, setOwn] = useState(false);
  // "By ruling body": only the plants the books name for one body
  const [body, setBody] = useState<RulingId | null>(null);
  const [filtering, setFiltering] = useState(false);
  const groups = body ? ruledGroups(body, allGroups, land) : allGroups;
  // the group a next step asked for glows for a moment, so it is plain where to look
  const [lit, setLit] = useState<string | null>(null);
  // a next step from the gauges asks for a group: open its tab, or on a wide screen bring its heading into view
  useEffect(() => {
    if (!show || !groups.some((g) => g.id === show.id)) return;
    setTab(show.id);
    setLit(show.id);
    const t = window.setTimeout(() => setLit(null), 2200);
    if (layout === "column") {
      const h = document.getElementById(`pal-${show.id}`);
      h?.scrollIntoView({ block: "nearest" });
      h?.focus({ preventScroll: true });
    }
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show?.n]);
  const pick = (e: PaletteEntry) => (e.choice.kind === "gift" ? onGift(e.choice.role) : onChoose(e.choice));

  const custom = own ? <CustomPlant onDone={(c) => { setOwn(false); onChoose(c); }} onCancel={() => setOwn(false)} /> : null;
  const ownButton = (
    <Button variant="outline" className="w-full" aria-expanded={own} onClick={() => setOwn((v) => !v)}>
      Your own plant
    </Button>
  );
  const filter = (
    <div className="flex flex-col gap-2">
      <Button variant="quiet" className="w-full !justify-start" aria-expanded={filtering} onClick={() => setFiltering((v) => !v)}>
        {body ? `By ruling body: ${rulingName(body)}` : RULING_TAG.filter}
      </Button>
      {filtering ? (
        <>
          <p className="m-0 text-sm text-[var(--wr-soft)]">{RULING_TAG.filterHint}</p>
          <RulingFilter value={body} onChange={setBody} />
        </>
      ) : null}
      {body && !groups.length ? <p className="m-0 text-sm text-[var(--wr-soft)]">{RULING_TAG.none}</p> : null}
    </div>
  );
  const line = <p className="m-0 text-sm text-[var(--wr-soft)]">Chosen for your climate. Add your own plant any time.</p>;
  const chosenHint = groups.flatMap((g) => g.entries).find((e) => e.hint && same(choice, e.choice))?.hint;

  if (layout === "strip") {
    const group = groups.find((g) => g.id === tab) ?? groups[0];
    return (
      <section aria-labelledby="pal-head" className="flex flex-col gap-2">
        <h2 id="pal-head" className="sr-only">What to place</h2>
        {/* "By ruling body" lives in Custom features; while one body is chosen it stays at the top, where it is let go */}
        {body ? filter : null}
        {body ? (
          // one body's plants: its name is a label, not a tab to press
          groups.length ? (
            <p className="m-0 flex items-center gap-1.5 text-sm text-[var(--wr-soft)]" data-ruled-label>
              <RulingGlyph id={body} />
              {groups[0].title}
            </p>
          ) : null
        ) : (
          <div className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 pb-1 [scrollbar-width:thin]" role="group" aria-label="Kinds of things to place">
            {groups.map((g) => (
              <Chip key={g.id} onClick={() => setTab(g.id)} pressed={tab === g.id} className="flex-none min-h-11!">
                {shortTitle(g)}
              </Chip>
            ))}
          </div>
        )}
        {group ? (
          // the row swipes sideways: the next tile always peeks in at the edge, under a soft fade, so it is plain there is more
          <div className="relative">
          <div className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 pb-2" role="group" aria-label={group.title}>
            {group.entries.map((e) => (
              <button
                key={e.key}
                type="button"
                aria-pressed={e.choice.kind === "gift" ? undefined : same(choice, e.choice)}
                onClick={() => pick(e)}
                className="flex min-h-[76px] w-[78px] flex-none flex-col items-center justify-start gap-1 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-card)] px-1 py-2 text-center text-xs leading-tight text-[var(--wr-ink)] aria-pressed:border-[var(--wr-forest)] aria-pressed:bg-[var(--wr-sage)]"
              >
                <Glyph choice={e.choice} color={e.color} size={36} painted />
                <span className="[overflow-wrap:anywhere]">{e.name}</span>
                <PlantRulingChip plantId={plantIdOf(e.choice)} on={ruling} compact />
              </button>
            ))}
          </div>
          {group.entries.length > 3 ? <div aria-hidden className="pointer-events-none absolute -right-4 bottom-2 top-0 w-10 bg-gradient-to-l from-[var(--wr-paper)] to-transparent" /> : null}
          </div>
        ) : null}
        {!body && group?.id === "custom" ? filter : null}
        {/* the hint belongs to the chosen tile: a group that does not hold it shows no hint of another group's */}
        {chosenHint && group?.entries.some((e) => e.hint === chosenHint && same(choice, e.choice)) ? <p className="m-0 text-sm text-[var(--wr-soft)]">{chosenHint}</p> : null}
        {ownButton}
        {custom}
        {line}
      </section>
    );
  }

  return (
    <section aria-labelledby="pal-head" className="flex flex-col gap-1">
      <h2 id="pal-head" className="sr-only">What to place</h2>
      {body ? filter : null}
      {groups.map((g) => (
        <div key={g.id} role="group" aria-labelledby={`pal-${g.id}`} className={`flex flex-col rounded-lg transition-shadow ${lit === g.id ? "ring-2 ring-[var(--wr-gold)] ring-offset-2 ring-offset-[var(--wr-paper)]" : ""}`}>
          <h3 id={`pal-${g.id}`} tabIndex={-1} className="wr-eyebrow mb-1 mt-3 outline-offset-2 first:mt-0">
            {g.title}
          </h3>
          {g.entries.map((e) => (
            <button
              key={e.key}
              type="button"
              aria-pressed={e.choice.kind === "gift" ? undefined : same(choice, e.choice)}
              onClick={() => pick(e)}
              className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[15px] text-[var(--wr-ink)] hover:bg-[var(--wr-sage)] aria-pressed:bg-[var(--wr-sage)] aria-pressed:font-semibold [@media(pointer:coarse)]:min-h-11"
            >
              <Glyph choice={e.choice} color={e.color} size={28} painted />
              <span className="min-w-0">
                {e.name}
                <PlantRulingChip plantId={plantIdOf(e.choice)} on={ruling} className="ml-2" />
                {e.hint ? <span className="block text-xs font-normal leading-snug text-[var(--wr-soft)]">{e.hint}</span> : null}
              </span>
            </button>
          ))}
          {g.id === "custom" && !body ? <div className="mt-1">{filter}</div> : null}
        </div>
      ))}
      <div className="mt-3 flex flex-col gap-2">
        {ownButton}
        {custom}
        {line}
      </div>
    </section>
  );
}

function shortTitle(g: PaletteGroup): string {
  const t: Record<string, string> = { custom: "Custom features", family: "Family tree", great: "Great trees", fruit: "Fruit", fence: "Living fence", berries: "Berries", forest: "Food forest", water: "Water", soil: "Soil and waste", shelter: "Shelter and ways", wild: "Wild neighbors", gifts: "Gifts, no spot" };
  return t[g.id] ?? g.title;
}

const OWN_ROLES: { value: ItemRole; label: string }[] = [
  { value: "great-tree", label: "A great tree" },
  { value: "orchard", label: "A fruit tree" },
  { value: "fence-tree", label: "A fence tree" },
  { value: "fence-shrub", label: "A fence shrub" },
  { value: "berry", label: "A berry bush" },
  { value: "groundcover", label: "Groundcover" },
];

function CustomPlant({ onDone, onCancel }: { onDone: (c: Choice) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<ItemRole>("orchard");
  const [crown, setCrown] = useState("4");
  const [height, setHeight] = useState("5");
  const crownM = Number(crown);
  const heightM = Number(height);
  const ok = name.trim().length > 0 && crownM >= 0.2 && crownM <= 40 && heightM >= 0.1 && heightM <= 80;
  return (
    <form
      className="rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-card)] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onDone({ kind: "custom", role, custom: { name: name.trim(), crownM, heightM } });
      }}
    >
      <Field label="Its name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      <Select label="What is it for?" value={role} onChange={(e) => setRole(e.target.value as ItemRole)} options={OWN_ROLES} />
      <Field label="Crown width when grown, in meters" type="number" inputMode="decimal" min={0.2} max={40} step={0.1} value={crown} onChange={(e) => setCrown(e.target.value)} />
      <Field label="Height when grown, in meters" type="number" inputMode="decimal" min={0.1} max={80} step={0.1} value={height} onChange={(e) => setHeight(e.target.value)} />
      <div className="wr-btnrow mt-3">
        <Button type="submit" disabled={!ok}>
          Use this plant
        </Button>
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
