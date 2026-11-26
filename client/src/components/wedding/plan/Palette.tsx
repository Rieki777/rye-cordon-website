/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The palette: what a couple can place, grouped by what it is for. On a wide
 * screen every group is listed down the left. On a phone the groups are tabs
 * and the choices sit in one row you can swipe with a thumb. Plants come from
 * `plantsFor`, so what is offered suits the land's climate.
 */

import { useEffect, useState } from "react";
import { Button, Chip, Field, Select } from "@/components/wedding/kit";
import type { ItemRole } from "@shared/wedding/types";
import { type Choice, type DesignKind, type PaletteEntry, type PaletteGroup } from "./helpers";
import Glyph from "./Glyph";

const same = (a: Choice | null, b: Choice) => {
  if (!a || a.kind !== b.kind || a.role !== b.role) return false;
  if (a.kind === "plant" && b.kind === "plant") return a.plantId === b.plantId;
  if (a.kind === "layer" && b.kind === "layer") return a.layer === b.layer;
  return a.kind === "place" || a.kind === "gift" || a.kind === "line";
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
}

export default function Palette({ groups, choice, onChoose, onGift, layout, show }: PaletteProps) {
  // every design opens on the food forest: we lean toward food that grows like a forest
  const [tab, setTab] = useState((groups.find((g) => g.id === "forest") ?? groups[0])?.id ?? "");
  const [own, setOwn] = useState(false);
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
  const line = <p className="m-0 text-sm text-[var(--wr-soft)]">Chosen for your climate. Add your own plant any time.</p>;
  const chosenHint = groups.flatMap((g) => g.entries).find((e) => e.hint && same(choice, e.choice))?.hint;

  if (layout === "strip") {
    const group = groups.find((g) => g.id === tab) ?? groups[0];
    return (
      <section aria-labelledby="pal-head" className="flex flex-col gap-2">
        <h2 id="pal-head" className="sr-only">What to place</h2>
        <div className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 pb-1 [scrollbar-width:thin]" role="group" aria-label="Kinds of things to place">
          {groups.map((g) => (
            <Chip key={g.id} onClick={() => setTab(g.id)} pressed={tab === g.id} className="flex-none min-h-11!">
              {shortTitle(g)}
            </Chip>
          ))}
        </div>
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
              </button>
            ))}
          </div>
          {group.entries.length > 3 ? <div aria-hidden className="pointer-events-none absolute -right-4 bottom-2 top-0 w-10 bg-gradient-to-l from-[var(--wr-paper)] to-transparent" /> : null}
          </div>
        ) : null}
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
                {e.hint ? <span className="block text-xs font-normal leading-snug text-[var(--wr-soft)]">{e.hint}</span> : null}
              </span>
            </button>
          ))}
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
  const t: Record<string, string> = { family: "Family tree", great: "Great trees", fruit: "Fruit", fence: "Living fence", berries: "Berries", forest: "Food forest", water: "Water", soil: "Soil and waste", shelter: "Shelter and ways", wild: "Wild neighbors", gifts: "Gifts, no spot" };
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
