/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The same plan as a list, grouped by what each thing is, with a way to add
 * an item without the map. Everything the map can do can be done here, which
 * matters because a tap on bare land is not reachable by keyboard or screen
 * reader.
 */

import { useMemo, useState } from "react";
import { Button, Card, Check, Field, Segmented, Select } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { useDesignAct } from "./undo";
import { itemName } from "@shared/wedding/geometry";
import { ringArea } from "@shared/wedding/outline";
import { plantsFor, leftToClaim, type ClaimLike } from "@shared/wedding/land";
import type { ItemIn } from "@shared/wedding/steps";
import { ROLE_KIND, isLine, layerInfo, type Item, type ItemRole, type Plan, type Point } from "@shared/wedding/types";
import {
  LANDMARKS,
  areaItem,
  childItem,
  giftItem,
  isPlantChoice,
  kindOf,
  layerPlantItem,
  lineItem,
  lineWords,
  noGifts,
  landmarkWord,
  onLand,
  paletteFor,
  placeChoiceItem,
  rowItem,
  singleItem,
  wordsFor,
  type Choice,
  type DesignKind,
} from "./helpers";
import { healingMadeOnTheDay } from "@shared/wedding/healing";
import { HEALING_PARTNERS } from "@shared/wedding/healingPartners";
import { cornersOf, isCorner, possessive, standingIn } from "./corner";
import { growingAtHome, growingLabel } from "./growing";
import { groupByLayer, mixRows, styleOf } from "./garden";
import { gardenWords } from "@shared/wedding/polyculture";
import { PlantRulingChip, useRulingTags } from "./ruling";
import { isGrove } from "@shared/wedding/grove";

const GROUPS: { id: string; title: string; roles: ItemRole[] }[] = [
  { id: "family", title: "The family tree", roles: ["family-tree"] },
  { id: "great", title: "Great trees", roles: ["great-tree"] },
  { id: "fruit", title: "Fruit", roles: ["orchard"] },
  { id: "child", title: "Trees for the children", roles: ["child-tree"] },
  { id: "fence", title: "The living fence", roles: ["fence-tree", "fence-shrub"] },
  { id: "berries", title: "Berries and groundcover", roles: ["berry", "groundcover"] },
  { id: "small", title: "Small gifts for the trees", roles: ["companion"] },
  { id: "forest", title: "Food forest plants", roles: ["layer-plant", "healing"] },
  { id: "water", title: "Water, home and bees", roles: ["pond", "house", "garden", "mound", "gazebo", "sleep-shelter", "bath", "hives", "hens", "goats"] },
  { id: "water2", title: "Springs, tanks and lines of water", roles: ["well", "tank", "greywater", "creek", "swale"] },
  { id: "soil", title: "Soil and waste", roles: ["compost", "blackwater"] },
  { id: "shelter", title: "Shelter and ways", roles: ["building", "zone", "path"] },
  { id: "wild", title: "Wild neighbors", roles: ["habitat"] },
  { id: "gifts", title: "Gifts with no spot", roles: ["work", "material", "tool", "animal", "feast", "music", "craft"] },
];

/** What an item is, in a few plain words: "Pear, low tree layer", "Creek, 34 m long, 5 points". */
/** The family grove is a clearing, not a thing anyone plants or brings: the list says what it is. */
const GROVE_LINE = "A clearing around the family tree, with room for a tree for each birth and for each one remembered.";

function kindWords(it: Item, design: DesignKind): string {
  // a couple already together names their things as a land design does: "The mound"
  const kind = design === "together" ? "land" : design;
  if (it.role === "layer-plant") {
    const layer = layerInfo(it.layer)?.name ?? "Plant";
    const name = itemName(it, kind);
    return name === layer ? `${layer} layer` : `${name}, ${layer.toLowerCase()} layer`;
  }
  if (it.role === "garden") {
    const n = it.mix?.length ?? 0;
    return `${itemName(it, kind)}, ${gardenWords(styleOf(it)).name.toLowerCase()}, ${n ? `${n} ${n === 1 ? "plant" : "plants"}` : "no plants chosen yet"}`;
  }
  if (isLine(it.role) && it.path) return `${itemName(it, kind)}, ${lineWords(it.path)}`;
  return itemName(it, kind);
}

/** "Open to guests", "3 of 12 taken", "Not offered". */
/** Whether it is offered, and how much of it is taken. An open design with a planting day says it of its circle, never of guests. */
function giftStatus(item: Item, claims: ClaimLike[], land = false, kind: DesignKind = land ? "land" : "wedding"): string {
  // R-21: a healing whole is never a gift; it is made together on the day
  if (item.role === "healing") return healingMadeOnTheDay(kind).short;
  if (!item.gift.open) return land ? "Not open to the circle" : "Not offered to guests";
  const left = leftToClaim(item, claims);
  const taken = item.qty - left;
  if (taken <= 0) return item.gift.talkFirst ? "Open, with a talk first" : land ? "Open to the circle" : "Open to guests";
  if (left <= 0) return "All taken";
  return `${taken} of ${item.qty} taken`;
}

export interface ListViewProps {
  plan: Plan;
  claims: ClaimLike[];
  selectedId: string | null;
  onEdit: (id: string) => void;
}

export default function ListView({ plan, claims, selectedId, onEdit }: ListViewProps) {
  const kind = kindOf(plan);
  const words = wordsFor(kind);
  const [rulingOn] = useRulingTags(plan.kind);
  const [homeOnly, setHomeOnly] = useState(false);
  // a homestead has no gifts: its list has no gift group and no gift status
  const groups = listGroups(words.land, words.smallGroup);
  const corners = cornersOf(plan);
  // what stands in a corner is listed under it, once
  const inCorner = new Map<string, string>();
  for (const c of corners) for (const it of standingIn(plan, c)) if (!inCorner.has(it.id)) inCorner.set(it.id, c.id);
  const homeIds = new Set(growingAtHome(plan.items).map((i) => i.id));
  const shown = (it: Item) => !homeOnly || homeIds.has(it.id);
  const anyPlant = plan.items.some((i) => ROLE_KIND[i.role] === "plant");
  const nothingHome = homeOnly && homeIds.size === 0;

  const row = (it: Item) => (
    <li key={it.id}>
      <Card tone={it.id === selectedId ? "selected" : "plain"} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 !p-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 font-semibold">
            {it.label}
            <PlantRulingChip plantId={ROLE_KIND[it.role] === "plant" ? it.plantId : undefined} on={rulingOn} className="ml-2 font-normal" />
          </p>
          {isGrove(it) ? (
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">{GROVE_LINE}</p>
          ) : (
          <p className="m-0 text-[15px] text-[var(--wr-soft)]">
            {kindWords(it, kind)}
            {isLine(it.role) || it.role === "garden" ? "" : `, ${ROLE_KIND[it.role] === "plant" ? `${it.qty} ${it.qty === 1 ? "plant" : "plants"}` : it.qty > 1 ? `${it.qty} of them` : "one"}`}
            {it.row ? ", in a row" : it.outline ? `, a shape of its own, about ${Math.round(ringArea(it) ?? 0).toLocaleString("en-US")} square meters` : it.area && ROLE_KIND[it.role] === "plant" ? ", in an area" : ""}
            {". "}
            {it.when === "day" ? `${ROLE_KIND[it.role] === "plant" ? words.first : words.firstThing}.` : it.round ? `${words.laterIn}: ${it.round}.` : `${words.laterIn}.`}
            {noGifts(plan) ? "" : ` ${giftStatus(it, claims, words.land, kindOf(plan))}.`}
            {it.growing ? ` ${growingLabel(it.growing)}.` : ""}
          </p>
          )}
          {it.role === "garden" && it.mix?.length ? <MixFold item={it} plan={plan} /> : null}
        </div>
        <Button variant="outline" onClick={() => onEdit(it.id)} aria-label={`Edit ${it.label}`}>
          Edit
        </Button>
      </Card>
    </li>
  );

  return (
    <div className="flex flex-col gap-4">
      <AddItem plan={plan} onAdded={onEdit} />
      {anyPlant ? (
        <div className="flex flex-col gap-1">
          <Check label="Growing at home" hint="Only plants that are still a seed, in a pot, or ready to go into the ground." checked={homeOnly} onChange={(e) => setHomeOnly(e.target.checked)} />
          {nothingHome ? <p className="m-0 text-[15px] text-[var(--wr-soft)]">Nothing is marked yet. Open a plant, and under "Where it is now" say where it is.</p> : null}
        </div>
      ) : null}
      {corners.map((c) => {
        const inside = standingIn(plan, c).filter(shown);
        if (homeOnly && !inside.length) return null;
        const who = c.childName ?? "a child";
        return (
          <section key={c.id} aria-labelledby={`list-corner-${c.id}`}>
            <h2 id={`list-corner-${c.id}`} className="wr-eyebrow mb-2 mt-0">
              A corner for {who}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {homeOnly ? null : row(c)}
              {inside.length ? inside.map(row) : homeOnly ? null : (
                <li className="text-[15px] text-[var(--wr-soft)]">Nothing stands in {possessive(who)} corner yet.</li>
              )}
            </ul>
          </section>
        );
      })}
      {groups.map((g) => {
        const items = plan.items.filter((i) => g.roles.includes(i.role) && !isCorner(i) && !inCorner.has(i.id) && shown(i));
        if (!items.length) return null;
        return (
          <section key={g.id} aria-labelledby={`list-${g.id}`}>
            <h2 id={`list-${g.id}`} className="wr-eyebrow mb-2 mt-0">
              {g.title}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">{items.map(row)}</ul>
          </section>
        );
      })}
    </div>
  );
}

/** A garden opens to its mix, by layer. */
function MixFold({ item, plan }: { item: Item; plan: Plan }) {
  const groups = groupByLayer(mixRows(item.mix, plan.land));
  return (
    <details className="mt-1 text-[15px]">
      <summary className="flex min-h-11 cursor-pointer items-center text-[var(--wr-river-deep)] underline underline-offset-4">What grows in it</summary>
      <ul className="m-0 mb-1 list-none p-0">
        {groups.map((g) => (
          <li key={g.layer} className="py-0.5">
            <span className="font-semibold">{layerInfo(g.layer)?.name}: </span>
            {g.rows.map((r) => r.plant.name).join(", ")}
          </li>
        ))}
      </ul>
    </details>
  );
}

function listGroups(land: boolean, smallGroup: string) {
  return GROUPS.filter((g) => !(land && g.id === "gifts")).map((g) => (g.id === "small" ? { ...g, title: smallGroup } : g));
}

/* ---------------- adding without the map ---------------- */

type Shape = "one" | "row" | "area";
type Where = "meters" | "near";

function AddItem({ plan, onAdded }: { plan: Plan; onAdded: (id: string) => void }) {
  const act = useDesignAct();
  const { error } = useWedding();
  const { land } = plan;
  const design = kindOf(plan);
  // the family grove is offered only to a design with none, as the map's palette does
  const hasGrove = plan.items.some((i) => i.role === "zone" && i.grove);
  const groups = useMemo(() => paletteFor(land, design, { hasGrove, healing: HEALING_PARTNERS }), [land, design, hasGrove]);
  const entries = useMemo(() => groups.flatMap((g) => g.entries.map((e) => ({ ...e, group: g.id }))), [groups]);
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState("");
  const [childPlant, setChildPlant] = useState("");
  const [childName, setChildName] = useState("");
  const [own, setOwn] = useState({ name: "", role: "orchard" as ItemRole, crown: "4", height: "5" });
  const [shape, setShape] = useState<Shape>("one");
  const [where, setWhere] = useState<Where>("meters");
  const [x, setX] = useState(String(Math.round(land.widthM / 2)));
  const [y, setY] = useState(String(Math.round(land.depthM / 2)));
  const [x2, setX2] = useState(String(Math.min(land.widthM, Math.round(land.widthM / 2) + 10)));
  const [y2, setY2] = useState(String(Math.round(land.depthM / 2)));
  const [near, setNear] = useState("");
  const [w, setW] = useState("10");
  const [h, setH] = useState("8");
  const [layerLabel, setLayerLabel] = useState("");
  const [refused, setRefused] = useState(false);
  const landmarks = plan.items.filter((i) => LANDMARKS.includes(i.role) && i.at);

  const isChild = what === "child";
  const isOwn = what === "own";
  const entry = entries.find((e) => e.key === what);
  // lane 4: a shape of its own is drawn by hand on the map; here it is named, said plainly, and never added as something else
  const kind: "plant" | "place" | "gift" | "layer" | "line" | "shape" | "none" = isChild || isOwn ? "plant" : entry ? (entry.choice.kind === "shape" ? "shape" : entry.choice.kind === "gift" ? "gift" : entry.choice.kind === "place" ? "place" : entry.choice.kind === "layer" ? "layer" : entry.choice.kind === "line" ? "line" : "plant") : "none";
  // a row and a line are each told by where they start and where they end
  const twoPoints = (kind === "plant" && shape === "row") || kind === "line";
  const plantEntry = (): Extract<Choice, { kind: "plant" | "custom" }> | null => {
    if (isOwn) {
      const crownM = Number(own.crown);
      const heightM = Number(own.height);
      if (!own.name.trim() || !(crownM >= 0.2 && crownM <= 40) || !(heightM >= 0.1 && heightM <= 80)) return null;
      return { kind: "custom", role: own.role, custom: { name: own.name.trim(), crownM, heightM } };
    }
    if (isChild) {
      const first = plantsFor("child-tree", land)[0];
      return first ? { kind: "plant", role: "child-tree", plantId: childPlant || first.id } : null;
    }
    return entry && isPlantChoice(entry.choice) ? entry.choice : null;
  };
  const point = (a: string, b: string): Point | null => {
    const px = Number(a);
    const py = Number(b);
    if (a.trim() === "" || b.trim() === "" || !Number.isFinite(px) || !Number.isFinite(py)) return null;
    return onLand({ x: px, y: py }, land);
  };

  const add = async () => {
    let item: ItemIn | null = null;
    if (kind === "gift" && entry && entry.choice.kind === "gift") {
      item = giftItem(entry.choice.role);
    } else {
      let at: Point | null = null;
      if (where === "near" && !twoPoints) {
        const lm = landmarks.find((l) => l.id === near);
        if (lm?.at) {
          const reach = lm.area ? Math.max(lm.area.w, lm.area.h) / 2 : 4;
          at = onLand({ x: lm.at.x + reach + 3, y: lm.at.y }, land);
        }
      } else at = point(x, y);
      if (!at) return;
      // a place stands as the map puts it: the family grove as the grove, a home with its look, a named home with its name
      if (kind === "place" && entry?.choice.kind === "place") item = placeChoiceItem(entry.choice, at, plan);
      else if (kind === "layer" && entry?.choice.kind === "layer") item = layerPlantItem(entry.choice.layer, at, layerLabel);
      else if (kind === "line" && entry?.choice.kind === "line") {
        const end = point(x2, y2);
        if (!end) return;
        item = lineItem(entry.choice.role, [at, end], plan);
      } else {
        const c = plantEntry();
        if (!c) return;
        if (isChild) item = childItem(c, childName, at, plan);
        else if (shape === "row") {
          const end = point(x2, y2);
          if (!end) return;
          item = rowItem(c, at, end, plan);
        } else if (shape === "area") {
          const aw = Number(w);
          const ah = Number(h);
          item = areaItem(c, at, plan, aw > 0 && ah > 0 ? { w: aw, h: ah } : undefined);
        } else item = singleItem(c, at, plan);
      }
    }
    if (!item) return;
    setRefused(false);
    const r = await act({ step: "item.add", item });
    // the design has its grove already: the other partner's, or one still on its way from the map
    if (!r && item.grove) setRefused(true);
    if (r?.id) {
      setOpen(false);
      setWhat("");
      setChildName("");
      setLayerLabel("");
      onAdded(r.id);
    }
  };

  if (!open) {
    return (
      <div>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Add something without the map
        </Button>
      </div>
    );
  }

  const childPlants = plantsFor("child-tree", land);
  return (
    <Card as="section" aria-labelledby="add-head">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <h2 id="add-head" className="wr-eyebrow m-0">
          Add something
        </h2>
        <Select label="What is it?" value={what} onChange={(e) => setWhat(e.target.value)}>
          <option value="">Choose one</option>
          {groups.map((g) => (
            <optgroup key={g.id} label={g.title}>
              {g.entries.map((e) => (
                <option key={e.key} value={e.key}>
                  {e.name}
                </option>
              ))}
            </optgroup>
          ))}
          <optgroup label="Something of your own">
            <option value="child">A tree for a child</option>
            <option value="own">Your own plant</option>
          </optgroup>
        </Select>

        {isChild ? (
          <>
            <Select label="Which tree" value={childPlant || childPlants[0]?.id || ""} onChange={(e) => setChildPlant(e.target.value)} options={childPlants.map((p) => ({ value: p.id, label: p.name }))} />
            <Field label="The child's name, if they have one" value={childName} maxLength={80} onChange={(e) => setChildName(e.target.value)} autoComplete="off" />
          </>
        ) : null}
        {isOwn ? (
          <>
            <Field label="Its name" value={own.name} maxLength={80} onChange={(e) => setOwn({ ...own, name: e.target.value })} autoComplete="off" />
            <Select
              label="What is it for?"
              value={own.role}
              onChange={(e) => setOwn({ ...own, role: e.target.value as ItemRole })}
              options={[
                { value: "great-tree", label: "A great tree" },
                { value: "orchard", label: "A fruit tree" },
                { value: "fence-tree", label: "A fence tree" },
                { value: "fence-shrub", label: "A fence shrub" },
                { value: "berry", label: "A berry bush" },
                { value: "groundcover", label: "Groundcover" },
              ]}
            />
            <Field label="Crown width when grown, in meters" type="number" inputMode="decimal" min={0.2} max={40} step={0.1} value={own.crown} onChange={(e) => setOwn({ ...own, crown: e.target.value })} />
            <Field label="Height when grown, in meters" type="number" inputMode="decimal" min={0.1} max={80} step={0.1} value={own.height} onChange={(e) => setOwn({ ...own, height: e.target.value })} />
          </>
        ) : null}

        {kind === "plant" && !isChild ? (
          <div className="mt-3">
            <Segmented
              label="How many places"
              value={shape}
              onChange={setShape}
              options={[
                { value: "one", label: "One plant" },
                { value: "row", label: "A row" },
                { value: "area", label: "An area" },
              ]}
            />
          </div>
        ) : null}

        {kind === "layer" ? <Field label="What is it, if you know?" hint="You can name it later." value={layerLabel} maxLength={120} onChange={(e) => setLayerLabel(e.target.value)} autoComplete="off" /> : null}

        {kind !== "gift" && kind !== "none" && kind !== "shape" ? (
          <>
            <div className="mt-3">
              <Segmented
                label="Where"
                value={twoPoints ? "meters" : where}
                onChange={setWhere}
                options={[
                  { value: "meters", label: "In meters" },
                  ...(landmarks.length && !twoPoints ? [{ value: "near" as Where, label: "Near something" }] : []),
                ]}
              />
            </div>
            {where === "near" && !twoPoints && landmarks.length ? (
              <Select
                label="Near"
                value={near || landmarks[0].id}
                onChange={(e) => setNear(e.target.value)}
                options={landmarks.map((l) => ({ value: l.id, label: `${l.label} (${landmarkWord(l.role)})` }))}
              />
            ) : (
              <div className="grid grid-cols-2 gap-x-3">
                <Field label={twoPoints ? "Start, from the left (m)" : "From the left (m)"} type="number" inputMode="decimal" min={0} max={land.widthM} step={0.1} value={x} onChange={(e) => setX(e.target.value)} />
                <Field label={twoPoints ? "Start, from the top (m)" : "From the top (m)"} type="number" inputMode="decimal" min={0} max={land.depthM} step={0.1} value={y} onChange={(e) => setY(e.target.value)} />
                {twoPoints ? (
                  <>
                    <Field label="End, from the left (m)" type="number" inputMode="decimal" min={0} max={land.widthM} step={0.1} value={x2} onChange={(e) => setX2(e.target.value)} />
                    <Field label="End, from the top (m)" type="number" inputMode="decimal" min={0} max={land.depthM} step={0.1} value={y2} onChange={(e) => setY2(e.target.value)} />
                  </>
                ) : null}
              </div>
            )}
            {shape === "area" && kind === "plant" ? (
              <>
                <div className="grid grid-cols-2 gap-x-3">
                  <Field label="Width (m)" type="number" inputMode="decimal" min={0.5} step={0.5} value={w} onChange={(e) => setW(e.target.value)} />
                  <Field label="Depth (m)" type="number" inputMode="decimal" min={0.5} step={0.5} value={h} onChange={(e) => setH(e.target.value)} />
                </div>
                {/* lane 4: the one thing the list cannot do, said plainly */}
                <p className="m-0 mt-1 text-sm text-[var(--wr-soft)]" data-shape-pointer>
                  Here an area is an oval, and you set its size. A shape of your own, drawn round by hand, needs a mouse or a finger on the map.
                </p>
              </>
            ) : null}
          </>
        ) : null}
        {kind === "shape" ? (
          <p className="mb-0 mt-3 text-[15px] text-[var(--wr-soft)]" data-shape-pointer>
            This one is a shape of your own, drawn round by hand on the map, so it needs a mouse or a finger there. I cannot draw it from the list.
          </p>
        ) : null}
        {kind === "gift" ? <p className="mb-0 mt-3 text-[15px] text-[var(--wr-soft)]">This one has no spot on the land. You can say more about it after it is added.</p> : null}
        {refused && error === "has-grove" ? (
          <p className="wr-error mb-0 mt-3" role="alert">
            {TROUBLE["has-grove"]}
          </p>
        ) : null}

        <div className="wr-btnrow mt-4">
          <Button type="submit" disabled={kind === "none" || kind === "shape"}>
            Add to the design
          </Button>
          <Button variant="quiet" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
