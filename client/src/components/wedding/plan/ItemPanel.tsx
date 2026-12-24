/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The selected item: everything a couple can say about one tree, row, area or
 * place. It is the same panel beside the map on a wide screen, inside a sheet
 * on a phone, and beside the list. Each field saves when you leave it, as one
 * small `item.update`, so the other partner's changes are never overwritten.
 *
 * It has two tabs of its own. Design details holds what the thing is (its
 * name, layer, plant, variety, guild, where it stands, when). The registry
 * tab holds everything about it as a gift: who can bring it, what they should
 * know, who is already bringing it and how many, its day, and the way to its
 * own page in the registry. A wedding and a couple already together always
 * have the registry; an open design has it, named for the planting day, once
 * a planting day is called, and not before (`noGifts`).
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStage } from "@/components/wedding/nav";
import { Button, Card, Check, NewTab, Notice, Segmented, Select } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { itemName, pathLength } from "@shared/wedding/geometry";
import { companionsFor, type LandNote } from "@shared/wedding/land";
import { guildFor, isGuildCenter, isOpenLibrary } from "@shared/wedding/guilds";
import { plantById, plantWord } from "@shared/wedding/plants";
import type { ItemIn } from "@shared/wedding/steps";
import { LAYERS, ROLE_KIND, isLine, type Item, type Layer, type Plan, type Seat, type Years } from "@shared/wedding/types";
import { DraftArea, DraftField, NumberField, RequiredField } from "./fields";
import { healingMadeOnTheDay } from "@shared/wedding/healing";
import { areaQty, autoLabel, cap, crownSentence, duplicateOf, fromLibrary, kindOf, layerDefaultLabel, lengthOf, noGifts, plantInfo, plantsForLayerHere, r1, rowQty, swapChoices, touchedLine, wordsFor, type GiftPlan } from "./helpers";
import { layerOf } from "@shared/wedding/land";
import { TabBar, tabIds } from "./StageTabs";
import { useNow } from "./hooks";
import { GROWING_SOURCE, GROWING_STEPS, sizeForGrowing, type Growing } from "./growing";
import GardenPanel from "./GardenPanel";
import WindowsField from "./Windows";
import { ScentCard, type OnMarks } from "./SunPanel";
import { hasWindowsRole, isRound, reshape, treeShadeLine } from "./nature";
import HomeLook, { LOOK_WORDS } from "./HomeLook";
import { useDesignAct } from "./undo";
import { namingKind } from "@shared/wedding/terms";
import { PlantRulingChip, useRulingTags } from "./ruling";

const SIZES = [
  { value: "bare-root", label: "Bare root" },
  { value: "potted", label: "Potted" },
  { value: "seed", label: "Seed" },
  { value: "cutting", label: "Cutting" },
];
const TREE_GIFTS = new Set(["orchard", "family-tree", "child-tree"]);

/** The tab keys. Not "details", so a tab panel of the item is never taken for the stage's own Details panel. */
export type ItemTab = "design" | "registry";

/**
 * The item's own tabs and what each is called. Design details always; the
 * registry wherever the design has gifts at all, which is the one rule
 * `noGifts` keeps: a wedding's registry, a couple already together's gift
 * registry (they never read the word wedding), and an open design's planting day.
 */
export function itemTabs(plan: GiftPlan & { couple?: { together?: boolean } }): { tabs: ItemTab[]; names: Partial<Record<ItemTab, string>> } {
  const design = "Design details";
  if (noGifts(plan)) return { tabs: ["design"], names: { design } };
  const k = kindOf(plan);
  return { tabs: ["design", "registry"], names: { design, registry: k === "land" ? "Planting day" : k === "together" ? "Gift registry" : "Wedding registry" } };
}

/** What a tree that could hold a guild says before its plant is chosen. */
export const GUILD_POINTER = "It can be the heart of a guild: a ring of helpers around it, each with a job.";
export const GUILD_STEP = "Choose which plant it is. If I know helpers for it that suit your land, I will offer its guild.";
/** Said once a plant is chosen for a guild's heart and none of the helpers I know suit it on this land. */
export const noGuildLine = (name: string) => `I have no guild for ${name} on your land yet: none of the helpers I know suit it here. You can still ring it with helpers of your own from the plants beside the map.`;

export interface ItemPanelProps {
  item: Item;
  plan: Plan;
  seat: Seat;
  years: Years;
  notes: LandNote[];
  /** how many of this item guests have taken, to say so kindly */
  taken: number;
  onGone: () => void;
  onSelect: (id: string) => void;
  /** start stamping: every tap on the land adds another like this one */
  onStamp: (item: Item) => void;
  /** open the guild sheet for this tree */
  onGuild?: (item: Item) => void;
  /** a card in this panel marks its places on the map while it is open */
  onMarks?: OnMarks;
  /** inside a sheet that already shows its name: no card around it and no title of its own */
  bare?: boolean;
  /** beside a wide map: the home looks in two columns */
  wide?: boolean;
  /** lane 4: what a thing that can have a shape of its own shows first in Design details (what it is, and its shape's buttons) */
  shape?: ReactNode;
}

export default function ItemPanel({ item, plan, seat, years, notes, taken, onGone, onSelect, onStamp, onGuild, onMarks, bare = false, wide = false, shape }: ItemPanelProps) {
  const { error, view } = useWedding();
  const { href } = useStage();
  const [rulingOn] = useRulingTags(plan.kind);
  const act = useDesignAct();
  const now = useNow(15000);
  const [confirm, setConfirm] = useState(false);
  const [refused, setRefused] = useState(false);
  // the question before removing comes into view by itself, in the rail or the sheet it is in
  const confirmRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (confirm) confirmRef.current?.scrollIntoView?.({ block: "nearest", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [confirm]);
  const kind = ROLE_KIND[item.role];
  const info = plantInfo(item);
  const land = plan.land;
  const kindName = kindOf(plan);
  const words = wordsFor(kindName);

  const patch = (p: Partial<ItemIn>) => act({ step: "item.update", id: item.id, patch: p });
  const growNow = item.growing;
  /** "Where it is now": kept on the plant itself, so both of you see it. A seed or a pot also sets how the plant comes. */
  const whereNow = (g: Growing | "") => {
    if (!g) return;
    const size = sizeForGrowing(g);
    void patch({ growing: g, ...(size && size !== item.size ? { size } : {}) });
  };
  const crown = crownSentence(item, years);
  // a grown tree that would take the winter sun from the house or the garden: one calm sentence, or nothing
  const shade = treeShadeLine(plan, item);
  const tied = plan.items.filter((i) => i.companionOf === item.id);
  // the small plants and materials at a tree's foot, and the helpers a guild planted around it
  const small = tied.filter((i) => i.role !== "layer-plant");
  const helpers = tied.filter((i) => i.role === "layer-plant");
  const mine = notes.filter((n) => n.itemId === item.id && !n.id.startsWith("guild:"));
  // a guild is offered for a tree or large shrub of ours. A plant from the open library has no jobs on file yet.
  const chosenCenter = !!onGuild && !!(item.plantId || item.custom) && isGuildCenter(item);
  const guild = chosenCenter ? (isOpenLibrary(item) ? "library" : guildFor(item, land, { items: plan.items }) ? "ours" : "none") : null;
  // a tree with no plant chosen yet could still be the heart of one: say so, and what one step gets it. The helpers
  // depend on the tree (one that fixes its own nitrogen, a walnut's roots), so the guild waits for its plant.
  const pointer = !!onGuild && !item.plantId && !item.custom && isGuildCenter(item);
  const plantPick = useRef<HTMLDivElement>(null);
  const toPlant = () => {
    const sel = plantPick.current?.querySelector("select");
    sel?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    sel?.focus({ preventScroll: true });
  };
  const { tabs, names } = itemTabs(plan);
  const [tab, setTab] = useState<ItemTab>("design");
  const shown: ItemTab = tabs.includes(tab) ? tab : "design";
  // a registry tab that goes (a planting day called off) while it holds the keyboard gives it to Design details, not to the bare page
  const two = tabs.length > 1;
  const inRegistry = useRef(false);
  const designPanel = useRef<HTMLDivElement>(null);
  const hadTwo = useRef(two);
  useEffect(() => {
    if (hadTwo.current && !two && inRegistry.current) {
      const a = document.activeElement;
      if (!a || a === document.body) designPanel.current?.focus({ preventScroll: true });
    }
    if (!two) inRegistry.current = false;
    hadTwo.current = two;
  }, [two]);
  const watchFocus = {
    onFocusCapture: (e: React.FocusEvent) => {
      const t = e.target as Element;
      inRegistry.current = !!t.closest?.('[data-item-panel="registry"]') || t.id === tabIds(idBase, "registry").tab;
    },
    // a removed tab sends no blur in every browser, so only focus that went somewhere real counts as leaving
    onBlurCapture: (e: React.FocusEvent) => {
      if (e.relatedTarget) inRegistry.current = false;
    },
  };
  const idBase = `item-${bare ? "s" : "r"}-${item.id.replace(/[^\w-]/g, "")}`;
  const claims = view.circle.claims.filter((c) => c.itemId === item.id);
  const guildName = (() => {
    const p = plantById(item.plantId);
    return p ? plantWord(p) : itemName(item, namingKind(plan)).toLowerCase();
  })();
  const isLayer = item.role === "layer-plant";
  const line = isLine(item.role) && !!item.path;
  // a plant with none chosen yet (and no custom plant) is offered the plants of its layer that suit the land
  const plants = isLayer ? plantsForLayerHere(item.layer ?? 2, land) : kind === "plant" && item.plantId ? swapChoices(item, land) : kind === "plant" && !item.custom ? plantsForLayerHere(layerOf(item) ?? 2, land) : [];
  const hasPlant = plants.some((p) => p.id === item.plantId);
  const copyable = !!item.at && !line && kind !== "gift";

  const changePlant = (plantId: string) => {
    if (plantId === item.plantId) return;
    const was = autoLabel(item, plan);
    const next: Item = { ...item, plantId };
    const label = was !== null && was === item.label ? autoLabel(next, plan) : null;
    void patch({ plantId, ...(label ? { label } : {}) });
  };

  const changeLayer = (layer: Layer) => {
    if (layer === item.layer) return;
    // a plant still called by its layer's plain name follows the layer
    const rename = !item.plantId && item.layer && item.label === layerDefaultLabel(item.layer) ? { label: layerDefaultLabel(layer) } : {};
    void patch({ layer, ...rename });
  };
  /** a layer plant may take a plant from the suggestions, and its name when it still had the old plant's name or none of its own */
  const changeLayerPlant = (plantId: string) => {
    const next = plants.find((p) => p.id === plantId);
    if (!next || plantId === item.plantId) return;
    const was = plantInfo(item) ? itemName(item) : null;
    const plain = item.layer ? layerDefaultLabel(item.layer) : "";
    const rename = item.label === plain || (was !== null && item.label === was) ? { label: next.name } : {};
    void patch({ plantId, ...rename });
  };
  const duplicate = async () => {
    const copy = duplicateOf(item, land);
    if (!copy) return;
    const r = await act({ step: "item.add", item: copy });
    if (r?.id) onSelect(r.id);
  };

  // a changed size refits the plant count, but only when the count was the fitted one
  const resize = (w: number, h: number) => {
    const p: Partial<ItemIn> = { area: { w, h } };
    if (item.area && info) {
      const fitted = areaQty(item.area.w, item.area.h, info.spacingM);
      if (item.qty === fitted) p.qty = areaQty(w, h, info.spacingM);
    }
    void patch(p);
  };
  const moveEnd = (x: number, y: number) => {
    if (!item.at || !item.row) return;
    const to = { x, y };
    const p: Partial<ItemIn> = { row: to };
    if (info) {
      const fitted = rowQty(lengthOf(item.at, item.row), info.spacingM);
      if (item.qty === fitted) p.qty = rowQty(lengthOf(item.at, to), info.spacingM);
    }
    void patch(p);
  };
  const moveStart = (x: number, y: number) => {
    if (!item.at) return;
    const to = { x, y };
    const p: Partial<ItemIn> = { at: to };
    if (item.row && info) {
      const fitted = rowQty(lengthOf(item.at, item.row), info.spacingM);
      if (item.qty === fitted) p.qty = rowQty(lengthOf(to, item.row), info.spacingM);
    }
    void patch(p);
  };

  const addSmall = async () => {
    const list = companionsFor(item, land).map((c) => ({ ...c, companionOf: item.id }));
    if (list.length) await act({ step: "item.addMany", items: list });
  };

  const remove = async () => {
    const r = await act({ step: "item.remove", id: item.id });
    if (r) onGone();
    else setRefused(true);
    setConfirm(false);
  };

  const details = (
    <>
      <RequiredField label={words.land ? "Its name" : "What we call it"} hint={words.nameHint} value={item.label} maxLength={120} onSave={(label) => void patch({ label })} />
      <p className="m-0 mt-2 text-[15px] text-[var(--wr-soft)]">
        {itemName(item, namingKind(plan))}
        {item.variety ? `, ${item.variety}` : ""}
        {item.size ? `, ${SIZES.find((s) => s.value === item.size)?.label.toLowerCase()}` : ""}.
        {crown ? ` ${crown}` : ""}
      </p>
      {kind === "plant" && rulingOn && plantById(item.plantId)?.ruling ? (
        <p className="m-0 mt-1.5 text-[13px] text-[var(--wr-soft)]">
          <PlantRulingChip plantId={item.plantId} on />
        </p>
      ) : null}
      {shade ? <p className="m-0 mt-1 text-[15px] text-[var(--wr-river-deep)]">{shade}</p> : null}
      {fromLibrary(item) ? (
        <p className="m-0 mt-1 text-[13px] text-[var(--wr-soft)]">
          Plant data from{" "}
          <a href="https://permapeople.org" target="_blank" rel="noopener noreferrer" className="underline">
            Permapeople.org
            <NewTab />
          </a>
          , CC BY-SA 4.0.
        </p>
      ) : null}
      {copyable ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button variant="outline" className="!px-2" onClick={() => void duplicate()}>
            Duplicate
          </Button>
          <Button variant="outline" className="!px-2" onClick={() => onStamp(item)}>
            More like this
          </Button>
        </div>
      ) : null}

      {guild === "ours" ? (
        <div className="mt-3 flex flex-col gap-1" data-guild-offer>
          <Button variant="gold" onClick={() => onGuild?.(item)}>
            Want the {guildName} guild?
          </Button>
          <p className="m-0 text-[13px] text-[var(--wr-soft)]">A ring of helpers for it, each with a job. You choose them.</p>
        </div>
      ) : guild === "library" ? (
        <p className="m-0 mt-3 text-[13px] text-[var(--wr-soft)]">Guild suggestions come from my own library for now, so I have none for a plant from the open library.</p>
      ) : guild === "none" ? (
        <p className="m-0 mt-3 text-[13px] text-[var(--wr-soft)]" data-guild-none>
          {noGuildLine(guildName)}
        </p>
      ) : pointer && plants.length ? (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border-[1.5px] border-[var(--wr-gold)] bg-[var(--wr-gold-pale)] px-3 py-2" data-guild-pointer>
          <p className="m-0 text-[15px]">{GUILD_POINTER}</p>
          <p className="m-0 text-[13px] text-[var(--wr-soft)]">{GUILD_STEP}</p>
          <div>
            <Button variant="gold" onClick={toPlant}>
              Choose which plant
            </Button>
          </div>
        </div>
      ) : null}

      {mine.map((n) => (
        <Notice key={n.id} tone={n.tone} title={false} className="mt-2">
          {n.text}
        </Notice>
      ))}

      {isLayer ? (
        <>
          <Select label="Its layer" value={String(item.layer ?? 2)} onChange={(e) => changeLayer(Number(e.target.value) as Layer)}>
            {LAYERS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
          {plants.length ? (
            <div ref={plantPick}>
              <Select label="Which plant" hint="From plants that suit your land. Or call it what you like above." value={item.plantId ?? ""} onChange={(e) => changeLayerPlant(e.target.value)}>
                {!item.plantId ? <option value="">Not chosen from the list</option> : null}
                {plants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                {item.plantId && !hasPlant ? <option value={item.plantId}>{itemName(item)}</option> : null}
              </Select>
            </div>
          ) : null}
        </>
      ) : null}
      {line && item.path ? <p className="m-0 mt-2 text-[15px] text-[var(--wr-soft)]">{r1(pathLength(item.path))} meters long, drawn with {item.path.length} points. Drag its grip on the map to move all of it, or change where it starts below.</p> : null}
      {!isLayer && kind === "plant" && (item.plantId || plants.length) ? (
        <div ref={plantPick}>
          <Select label="Which plant" value={item.plantId ?? ""} onChange={(e) => changePlant(e.target.value)}>
            {!item.plantId ? <option value="">Not chosen from the list</option> : null}
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            {item.plantId && !hasPlant ? <option value={item.plantId}>{itemName(item)}</option> : null}
          </Select>
        </div>
      ) : null}
      {kind === "plant" ? (
        <>
          <DraftField label="Variety" hint="If you know one. Leave it open if you do not." value={item.variety ?? ""} maxLength={80} onSave={(variety) => void patch({ variety })} />
          <Select label="How it comes" value={item.size ?? ""} onChange={(e) => e.target.value && void patch({ size: e.target.value as ItemIn["size"] })}>
            {!item.size ? <option value="">Not chosen yet</option> : null}
            {SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
          <Select label="Where it is now" hint="For plants you are raising before the land is ready." value={growNow ?? ""} onChange={(e) => whereNow(e.target.value as Growing | "")}>
            {!growNow ? <option value="">Not said yet</option> : null}
            {GROWING_STEPS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </Select>
          <p className="m-0 mt-1 text-[13px] text-[var(--wr-soft)]">{GROWING_SOURCE}</p>
        </>
      ) : null}
      {item.role === "garden" ? <GardenPanel item={item} plan={plan} years={years} /> : null}
      {line || item.role === "garden" ? null : <NumberField
        label={kind === "gift" ? "How many" : kind === "place" ? "How many of these" : item.row ? "Plants in the row" : "How many plants"}
        value={item.qty}
        min={1}
        max={2000}
        onSave={(qty) => void patch({ qty: Math.round(qty) })}
        hint={item.row ? `The row is ${r1(item.at && item.row ? lengthOf(item.at, item.row) : 0)} m long.` : undefined}
      />}

      {hasWindowsRole(item) ? <HomeLook item={item} wide={wide} onPick={(look) => void act({ step: "item.update", id: item.id, patch: { look } }, lookSaid(item.label, look))} /> : null}
      {hasWindowsRole(item) && item.at ? (
        <>
          <div className="mt-3 flex flex-col gap-1">
            <div>
              <Button variant="outline" onClick={() => void patch({ area: reshape(item) })}>
                {isRound(item) ? "Make it long" : "Make it round"}
              </Button>
            </div>
            <p className="m-0 text-[13px] text-[var(--wr-soft)]">{isRound(item) ? "It is round to begin with, the way a house grows out of the land." : "It is long now. Make it round again any time."}</p>
          </div>
          <WindowsField item={item} upIs={land.upIs} onChange={(windows) => void patch({ windows })} />
          <div className="mt-3">
            <ScentCard plan={plan} itemId={item.id} onMarks={onMarks} />
          </div>
        </>
      ) : null}

      {item.at ? (
        <>
          <h3 className="wr-eyebrow mb-0 mt-4">Where it stands</h3>
          <div className="grid grid-cols-2 gap-x-3">
            <NumberField label={item.row || line ? "Start, from the left (m)" : "From the left (m)"} value={r1(item.at.x)} max={land.widthM} step={0.1} onSave={(x) => (item.row ? moveStart(x, item.at!.y) : void patch({ at: { x, y: item.at!.y } }))} />
            <NumberField label={item.row || line ? "Start, from the top (m)" : "From the top (m)"} value={r1(item.at.y)} max={land.depthM} step={0.1} onSave={(y) => (item.row ? moveStart(item.at!.x, y) : void patch({ at: { x: item.at!.x, y } }))} />
            {item.row ? (
              <>
                <NumberField label="End, from the left (m)" value={r1(item.row.x)} max={land.widthM} step={0.1} onSave={(x) => moveEnd(x, item.row!.y)} />
                <NumberField label="End, from the top (m)" value={r1(item.row.y)} max={land.depthM} step={0.1} onSave={(y) => moveEnd(item.row!.x, y)} />
              </>
            ) : null}
            {item.area || item.role === "pond" || item.role === "garden" ? (
              <>
                <NumberField label="Width (m)" value={r1(item.area?.w ?? 10)} min={0.5} max={land.widthM} step={0.5} onSave={(w) => resize(w, item.area?.h ?? 8)} />
                <NumberField label="Depth (m)" value={r1(item.area?.h ?? 8)} min={0.5} max={land.depthM} step={0.5} onSave={(h) => resize(item.area?.w ?? 10, h)} />
              </>
            ) : null}
          </div>
        </>
      ) : null}

      <h3 className="wr-eyebrow mb-0 mt-4">When</h3>
      <Segmented
        label={ROLE_KIND[item.role] === "plant" ? "Planted" : "It comes"}
        hideLabel
        value={item.when}
        onChange={(when) => void patch({ when })}
        options={[
          { value: "day", label: ROLE_KIND[item.role] === "plant" ? words.first : words.firstThing },
          { value: "later", label: words.later },
        ]}
      />
      {item.when === "later" ? <DraftField label="A name for that planting" hint={words.roundHint} value={item.round ?? ""} maxLength={80} onSave={(round) => void patch({ round })} /> : null}

      {helpers.length ? (
        <div className="mt-4">
          <h3 className="wr-eyebrow mb-1 mt-0">Its helpers</h3>
          <ul className="m-0 list-none p-0 text-[15px]">
            {helpers.map((s) => (
              <li key={s.id}>
                <button type="button" className="min-h-9 text-left underline decoration-[var(--wr-line-strong)] underline-offset-4 [@media(pointer:coarse)]:min-h-11" onClick={() => onSelect(s.id)}>
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {TREE_GIFTS.has(item.role) ? (
        <div className="mt-4">
          {small.length ? (
            <>
              <h3 className="wr-eyebrow mb-1 mt-0">{words.smallTitle}</h3>
              <ul className="m-0 list-none p-0 text-[15px]">
                {small.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="min-h-9 text-left underline decoration-[var(--wr-line-strong)] underline-offset-4 [@media(pointer:coarse)]:min-h-11" onClick={() => onSelect(s.id)}>
                      {s.label}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Button variant="outline" onClick={() => void addSmall()}>
              {words.smallAdd}
            </Button>
          )}
        </div>
      ) : null}
    </>
  );

  // the day it belongs to, as the list says it
  const itsDay = item.when === "day" ? (kind === "plant" ? words.first : words.firstThing) : item.round ? `${words.laterIn}: ${item.round}` : words.laterIn;
  const held = claims.filter((c) => !c.pending);
  const asked = claims.filter((c) => c.pending);
  const howMany = taken > 0 ? (item.qty > 1 ? `${taken} of ${item.qty} ${taken === 1 ? "is" : "are"} already being brought.` : "It is already being brought.") : item.gift.open ? "Nobody is bringing it yet." : null;

  // R-21: a healing whole is never a gift: its registry says plainly that it is made together on the day, and offers nothing
  const registry = item.role === "healing" ? (
    <>
      <h3 className="wr-eyebrow mb-0 mt-1">{words.land ? "For the planting day" : "As a gift"}</h3>
      <p className="m-0 mt-1 text-[15px]" data-healing-day>
        {healingMadeOnTheDay(kindName).line}
      </p>
    </>
  ) : (
    <>
      <h3 className="wr-eyebrow mb-0 mt-1">{words.land ? "For the planting day" : "As a gift"}</h3>
      <Check label={words.land ? "Open to the circle: a household can bring this" : "Guests can bring this"} checked={item.gift.open} onChange={(e) => void patch({ gift: { ...item.gift, open: e.target.checked } })} className="mt-2" />
      <Check
        label={words.land ? "Talk it over first" : "Talk with us first"}
        hint={words.land ? "For anything that lasts a lifetime. Anyone who offers to bring it waits for your yes." : "For animals, and anything that lasts a lifetime. Anyone who offers to bring it waits for your yes."}
        checked={!!item.gift.talkFirst}
        onChange={(e) => void patch({ gift: { ...item.gift, talkFirst: e.target.checked } })}
        className="mt-2"
      />
      <DraftField label="Where to find it" hint="Your own plain note, such as a nursery you trust. A web address is fine here." value={item.gift.findIt ?? ""} maxLength={300} onSave={(findIt) => void patch({ gift: { ...item.gift, findIt } })} />
      {kind === "gift" && !words.land ? (
        <DraftField label="The day, if it has one" hint="Year, month, day, like 2027-05-14." value={item.gift.date ?? ""} maxLength={10} placeholder="2027-05-14" onSave={(date) => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? void patch({ gift: { ...item.gift, date } }) : undefined)} />
      ) : null}
      <DraftArea label="A line for whoever brings it" value={item.gift.note ?? ""} maxLength={600} rows={2} onSave={(note) => void patch({ gift: { ...item.gift, note } })} />

      <h3 className="wr-eyebrow mb-0 mt-4">Who is bringing it</h3>
      {howMany ? <p className="m-0 mt-1 text-[15px] text-[var(--wr-river-deep)]">{howMany}</p> : null}
      {held.length || asked.length ? (
        <ul className="m-0 mt-1 list-none p-0 text-[15px]" data-item-bringers>
          {held.map((c) => (
            <li key={c.id}>
              {c.name || "Someone"}, {c.qty}.
            </li>
          ))}
          {asked.map((c) => (
            <li key={c.id} className="text-[var(--wr-soft)]">
              {c.name || "Someone"}, {c.qty}, waiting for your yes.
            </li>
          ))}
        </ul>
      ) : null}
      <p className="m-0 mt-3 text-[15px]">
        <span className="text-[var(--wr-soft)]">Its day: </span>
        {itsDay}.
      </p>
      <div className="mt-3">
        <Button variant="outline" href={href("circle", item.id)}>
          {words.land ? "See it in the circle" : "See it in the registry"}
        </Button>
      </div>
    </>
  );

  const both = two;
  const panel = (t: ItemTab, body: ReactNode) => {
    const ids = tabIds(idBase, t);
    const ref = t === "design" ? designPanel : undefined;
    return both ? (
      <div key={t} ref={ref} role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} hidden={t !== shown} tabIndex={-1} data-item-panel={t} className="flex flex-col gap-1 outline-none" {...watchFocus}>
        {body}
      </div>
    ) : (
      <div key={t} ref={ref} tabIndex={-1} data-item-panel={t} className="flex flex-col gap-1 outline-none">
        {body}
      </div>
    );
  };

  return (
    <Frame bare={bare} label={cap(item.label)}>
      {bare ? null : <h2 className="m-0 text-xl font-semibold leading-tight">{cap(item.label)}</h2>}
      {both ? (
        <div {...watchFocus}>
          <TabBar tabs={tabs} value={shown} onChange={setTab} label={`About ${cap(item.label)}`} look="bar" idBase={idBase} names={names} className="mb-1 mt-1" />
        </div>
      ) : null}
      {panel("design", shape ? (
        <>
          {shape}
          {details}
        </>
      ) : details)}
      {both ? panel("registry", registry) : null}

      <div data-item-foot>
        <p className="m-0 mt-4 text-sm text-[var(--wr-soft)]">{touchedLine(plan, item, seat, now)}</p>

        <div className="mt-3 border-t border-[var(--wr-line)] pt-3">
          {refused && error === "has-claims" ? (
            <Notice tone="care" title={false} className="mb-3">
              {TROUBLE["has-claims"]}
            </Notice>
          ) : null}
          {confirm ? (
            <div ref={confirmRef} className="flex scroll-my-6 flex-col gap-2" data-remove-ask>
              <p className="m-0">Remove {item.label}?</p>
              <div className="wr-btnrow">
                <Button onClick={() => void remove()}>Yes, remove it</Button>
                <Button variant="quiet" onClick={() => setConfirm(false)}>
                  Keep it
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="quiet"
              onClick={() => {
                setRefused(false);
                setConfirm(true);
              }}
            >
              Remove this
            </Button>
          )}
        </div>
      </div>
    </Frame>
  );
}

/** A card beside the map, or nothing at all inside a sheet that has its own frame. */
function Frame({ bare, label, children }: { bare: boolean; label: string; children: ReactNode }) {
  if (bare) return <div className="flex flex-col gap-1">{children}</div>;
  return (
    <Card tone="gold" as="section" aria-label={label} className="flex flex-col gap-1">
      {children}
    </Card>
  );
}

/** "The house is now an earthship." */
export function lookSaid(label: string, look: keyof typeof LOOK_WORDS): string {
  return `${cap(label)} is now ${LOOK_WORDS[look].as}.`;
}
