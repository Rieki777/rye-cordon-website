/** @jsxRuntime automatic @jsxImportSource react */
/*
 * One level of undo for the design. Every change to what stands on the land
 * (placing, moving, removing, a guild, a mix, a home's look) goes through
 * `useDesignAct()`. It remembers the items as they were just before, and once
 * the change has landed it works out the few steps that would put them back:
 * remove what was added, add back what was removed, and set back what was
 * changed. Undo sends those steps through the same `act` as everything else,
 * so the other person sees it like any other change.
 *
 * Outside the design stage (a test, the list on its own) the hook is plain
 * `act`, and nothing is remembered.
 */

import { createContext, useContext } from "react";
import { useWedding } from "@/components/wedding/store";
import type { ItemIn, Step } from "@shared/wedding/steps";
import { DEFAULT_BUILDING_LOOK, type Item, type Land } from "@shared/wedding/types";

/** What `act` answers: the new id, or null when the step was refused. */
export type ActResult = { id?: string } | null;
export type DesignAct = (step: Step, said?: string) => Promise<ActResult>;

/** The stage hands its own `act` down, the one that remembers. */
export const DesignActContext = createContext<DesignAct | null>(null);

/** `act` that the design stage can undo; plain `act` anywhere else. */
export function useDesignAct(): DesignAct {
  const own = useContext(DesignActContext);
  const { act } = useWedding();
  return own ?? ((step: Step) => act(step));
}

/** How many items one step may carry back (the server takes up to 400, and 999 is the most a list reference can name). */
const BULK = 400;

/** Steps that change what stands on the land, and so can be undone. */
export const UNDOABLE = new Set<Step["step"]>(["item.add", "item.addMany", "item.update", "item.remove", "items.replace", "land.set"]);

/* ---------------- what changed, and how to put it back ---------------- */

/** The fields of an item a person can send. Everything else (id, who touched it, when) is the server's. */
const FIELDS = [
  "role",
  "plantId",
  "custom",
  "label",
  "at",
  "row",
  "area",
  "path",
  "look",
  "windows",
  "growing",
  "style",
  "mix",
  "layer",
  "qty",
  "when",
  "round",
  "variety",
  "size",
  "partnerOf",
  "companionOf",
  "childName",
  "remembrance",
  "gift",
] as const satisfies readonly (keyof ItemIn)[];
type Field = (typeof FIELDS)[number];

/** The way back for a field that was empty before and has a value now. Fields with no plain empty value are left as they are. */
const EMPTY: Partial<Record<Field, unknown>> = { mix: [], windows: [], look: DEFAULT_BUILDING_LOOK, variety: "", round: "" };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** An item as it can be sent again. */
export function asItemIn(it: Item): ItemIn {
  const out: Record<string, unknown> = {};
  for (const f of FIELDS) if (it[f] !== undefined) out[f] = it[f];
  return out as ItemIn;
}

export interface UndoPlan {
  /** ids that are new: undo removes them */
  added: string[];
  /** items that went away: undo adds them back, and ties their small plants to them again */
  removed: Item[];
  /** items that changed: undo sets these fields back */
  changed: { id: string; patch: Partial<ItemIn> }[];
  /** items that were tied to a removed one (its small plants, its pollination partner): tied again when it comes back */
  ties: { id: string; to: string; key: "companionOf" | "partnerOf" }[];
  /** the land as it was (its size, its line, its gate, its picture's scale), when the change was to the land */
  land?: Step;
  /**
   * The items either side of a change to the land. A change to the line takes
   * the living fence and the gate with it, and may move what it left outside
   * (shared/wedding/land.ts, fitToLine), so undo puts the land back first and
   * then takes back only what the change did (`landUndoSteps`).
   */
  before?: Item[];
  after?: Item[];
}

type LandSet = Extract<Step, { step: "land.set" }>;

/**
 * The one step that puts the land back as it was before `step`: its size, its
 * line and how it is drawn, its gate, and its picture's place and scale. A
 * picture that was removed cannot come back this way, so that has no undo.
 */
export function landBack(before: Land, step: Step): LandSet | null {
  if (step.step !== "land.set") return null;
  if (step.image === null) return null;
  const back: LandSet = { step: "land.set" };
  let any = false;
  if (step.widthM !== undefined) {
    back.widthM = before.widthM;
    any = true;
  }
  if (step.depthM !== undefined) {
    back.depthM = before.depthM;
    any = true;
  }
  if (step.boundary !== undefined) {
    back.boundary = before.boundary ?? null;
    if (before.boundary && before.boundarySoft) back.boundarySoft = true;
    any = true;
  } else if (step.boundarySoft !== undefined) {
    back.boundarySoft = !!before.boundarySoft;
    any = true;
  }
  // a change to the line or the frame may move the gate onto the new line, so its way back carries the gate as it was
  if ((step.gate !== undefined || step.boundary !== undefined || step.widthM !== undefined || step.depthM !== undefined) && before.gate) {
    back.gate = before.gate;
    any = true;
  }
  if (step.image && before.image) {
    back.image = { at: before.image.at, mPerPx: before.image.mPerPx, scaled: before.image.scaled, fade: before.image.fade };
    any = true;
  }
  if (step.ecoregion !== undefined) {
    back.ecoregion = before.ecoregion ?? null;
    any = true;
  }
  return any ? back : null;
}

/** What one change did to the items, worked out from before and after. */
export function undoPlanFor(before: Item[], after: Item[]): UndoPlan {
  const was = new Map(before.map((i) => [i.id, i]));
  const now = new Map(after.map((i) => [i.id, i]));
  const added = after.filter((i) => !was.has(i.id)).map((i) => i.id);
  const removed = before.filter((i) => !now.has(i.id));
  const changed: UndoPlan["changed"] = [];
  const gone = new Set(removed.map((r) => r.id));
  const ties: UndoPlan["ties"] = [];
  for (const old of before) {
    if (!now.has(old.id)) continue;
    if (old.companionOf && gone.has(old.companionOf)) ties.push({ id: old.id, to: old.companionOf, key: "companionOf" });
    if (old.partnerOf && gone.has(old.partnerOf)) ties.push({ id: old.id, to: old.partnerOf, key: "partnerOf" });
  }
  for (const old of before) {
    const cur = now.get(old.id);
    if (!cur) continue;
    const patch: Record<string, unknown> = {};
    for (const f of FIELDS) {
      if (same(old[f], cur[f])) continue;
      if (old[f] !== undefined) patch[f] = old[f];
      else if (f in EMPTY) patch[f] = EMPTY[f];
    }
    // an item that only lost its tie to something removed is tied again when that comes back
    if (old.companionOf && gone.has(old.companionOf)) delete patch.companionOf;
    if (old.partnerOf && gone.has(old.partnerOf)) delete patch.partnerOf;
    if (Object.keys(patch).length) changed.push({ id: old.id, patch: patch as Partial<ItemIn> });
  }
  return { added, removed, changed, ties };
}

export const isEmptyPlan = (p: UndoPlan) => !p.added.length && !p.removed.length && !p.changed.length && !p.land;

/**
 * The steps that take back a change to the land, once the land itself is back,
 * and only what that change did. A change to the line takes the living fence,
 * the gate and anything left outside with it (shared/wedding/land.ts,
 * fitToLine); putting the land back runs the same rule again. So, item by item:
 *
 * - a row the change added goes, and one it took away comes back;
 * - a field the change set is set back, unless someone has changed that field
 *   since (then theirs stays);
 * - a row the way back itself added (laying the fence along the old line) goes,
 *   since the rows that stood there come back as they were;
 * - anything someone added, changed or removed since is left as it is now.
 *
 * `before` and `after` are the items either side of the change, `current` as
 * they stood when undo was pressed, and `now` once the land is back.
 */
export function landUndoSteps(before: Item[], after: Item[], current: Item[], now: Item[]): { remove: string[]; add: Item[]; update: { id: string; patch: Partial<ItemIn> }[] } {
  const B = new Map(before.map((i) => [i.id, i]));
  const A = new Map(after.map((i) => [i.id, i]));
  const C = new Map(current.map((i) => [i.id, i]));
  const N = new Map(now.map((i) => [i.id, i]));
  const remove: string[] = [];
  const add: Item[] = [];
  const update: { id: string; patch: Partial<ItemIn> }[] = [];
  const ids = new Set<string>([...Array.from(B.keys()), ...Array.from(A.keys()), ...Array.from(C.keys()), ...Array.from(N.keys())]);
  for (const id of Array.from(ids)) {
    const b = B.get(id);
    const a = A.get(id);
    const c = C.get(id);
    const n = N.get(id);
    if (a && !b) {
      // the change added it: it goes
      if (n) remove.push(id);
    } else if (b && !a) {
      // the change took it away: it comes back as it was
      if (!n) add.push(b);
    } else if (b && a) {
      if (!c) continue; // someone removed it since: it stays away
      // field by field: what the change set goes back, what someone changed since stays theirs
      const want: Record<string, unknown> = {};
      for (const f of FIELDS) want[f] = same(c[f], a[f]) ? b[f] : (n ?? c)[f];
      if (!n) {
        const back = { ...c } as Record<string, unknown>;
        for (const f of FIELDS) if (want[f] === undefined) delete back[f];
        else back[f] = want[f];
        add.push(back as unknown as Item);
        continue;
      }
      const patch: Record<string, unknown> = {};
      for (const f of FIELDS) {
        if (same(n[f], want[f])) continue;
        if (want[f] !== undefined) patch[f] = want[f];
        else if (f in EMPTY) patch[f] = EMPTY[f];
      }
      if (Object.keys(patch).length) update.push({ id, patch: patch as Partial<ItemIn> });
    } else if (!c && n) {
      // the way back made it (a row laid along the old line): the rows that stood there come back instead
      remove.push(id);
    } else if (c && !n) {
      // someone added it since, and the way back took it: it comes back as they left it
      add.push(c);
    }
  }
  return { remove, add, update };
}

/** A land change taken back as far as it could be: how many steps went through, and the names of what had to stay (someone is bringing plants for it). */
export interface UndoOutcome {
  done: number;
  kept: string[];
  /** the land itself could not be put back */
  refused: boolean;
}

/**
 * Take back a change to the land: the land first (its frame may need to grow
 * before the items fit it), then only what the change did to the items
 * (`landUndoSteps`), so what the other partner did meanwhile stays. A row that
 * someone has since promised plants for cannot be taken away, and a count
 * cannot drop below what is promised: those stay, and are named.
 */
export async function runLandUndo(p: UndoPlan & { land: Step; before: Item[] }, current: Item[], act: (step: Step) => Promise<ActResult>, read: () => Promise<Item[]>): Promise<UndoOutcome> {
  const out: UndoOutcome = { done: 0, kept: [], refused: false };
  if (!(await act(p.land))) {
    out.refused = true;
    return out;
  }
  out.done++;
  const now = await read();
  const steps = landUndoSteps(p.before, p.after ?? current, current, now);
  const name = (id: string) => now.find((i) => i.id === id)?.label ?? current.find((i) => i.id === id)?.label ?? "it";
  for (const id of steps.remove) {
    if (await act({ step: "item.remove", id })) out.done++;
    else out.kept.push(name(id));
  }
  if (steps.add.length) {
    for (let k = 0; k < steps.add.length; k += BULK) {
      const here = new Set(now.map((i) => i.id));
      const items = steps.add.slice(k, k + BULK).map((old) => {
        const item = asItemIn(old);
        if (item.companionOf && !here.has(item.companionOf)) delete item.companionOf;
        if (item.partnerOf && !here.has(item.partnerOf)) delete item.partnerOf;
        return item;
      });
      if (await act({ step: "item.addMany", items })) out.done++;
    }
  }
  for (const u of steps.update) {
    if (await act({ step: "item.update", id: u.id, patch: u.patch })) {
      out.done++;
      continue;
    }
    // more plants are promised than it held before: it goes back to its place, and keeps the count it has
    if (u.patch.qty === undefined) continue;
    const { qty: _qty, ...rest } = u.patch;
    if (Object.keys(rest).length && (await act({ step: "item.update", id: u.id, patch: rest }))) out.done++;
    out.kept.push(name(u.id));
  }
  return out;
}

/**
 * Put it back. Each step goes out in turn; things that someone else has
 * changed or removed meanwhile are left as they are. Answers how many steps
 * went through.
 */
export async function runUndo(p: UndoPlan, current: Item[], act: (step: Step) => Promise<ActResult>, read?: () => Promise<Item[]>): Promise<number> {
  if (p.land && p.before) return (await runLandUndo({ ...p, land: p.land, before: p.before }, current, act, read ?? (async () => current))).done;
  const here = new Set(current.map((i) => i.id));
  let done = 0;
  if (p.land && (await act(p.land))) done++;
  for (const id of p.added) {
    if (!here.has(id)) continue;
    if (await act({ step: "item.remove", id })) done++;
  }
  for (const c of p.changed) {
    if (!here.has(c.id)) continue;
    if (await act({ step: "item.update", id: c.id, patch: c.patch })) done++;
  }
  const back = new Map<string, string>();
  // many at once (starting over): one step, each tie between them kept by its place in the list
  if (p.removed.length > 1) {
    for (let k = 0; k < p.removed.length; k += BULK) {
      const part = p.removed.slice(k, k + BULK);
      const at = new Map(part.map((it, i) => [it.id, i]));
      const ref = (id: string | undefined) => (!id ? undefined : at.has(id) ? `bk${String(at.get(id)).padStart(3, "0")}` : here.has(id) ? id : undefined);
      const items = part.map((old) => {
        const item = asItemIn(old);
        const c = ref(old.companionOf);
        const q = ref(old.partnerOf);
        if (c) item.companionOf = c;
        else delete item.companionOf;
        if (q) item.partnerOf = q;
        else delete item.partnerOf;
        return item;
      });
      if (await act({ step: "item.addMany", items })) done++;
    }
    return done;
  }
  for (const old of p.removed) {
    // what it was tied to may itself be coming back under a new id
    const item = asItemIn(old);
    if (item.companionOf && !here.has(item.companionOf)) item.companionOf = back.get(item.companionOf);
    if (item.partnerOf && !here.has(item.partnerOf)) item.partnerOf = back.get(item.partnerOf);
    if (!item.companionOf) delete item.companionOf;
    if (!item.partnerOf) delete item.partnerOf;
    const r = await act({ step: "item.add", item });
    if (!r) continue;
    done++;
    if (r.id) back.set(old.id, r.id);
  }
  // the small plants that stood at its feet belong to it again
  for (const t of p.ties) {
    const to = back.get(t.to);
    if (!to || !here.has(t.id)) continue;
    if (await act({ step: "item.update", id: t.id, patch: { [t.key]: to } })) done++;
  }
  return done;
}

/** The line the status says for a change, in my own words. */
export function saidFor(step: Step, items: Item[]): string {
  const name = (id: string) => items.find((i) => i.id === id)?.label ?? "it";
  switch (step.step) {
    case "item.add":
      return step.item.at ? `Placed ${step.item.label}.` : `Added ${step.item.label}.`;
    case "item.addMany":
      return step.items.length === 1 ? `Placed ${step.items[0].label}.` : `Placed ${step.items.length} things.`;
    case "item.remove":
      return `Removed ${name(step.id)}.`;
    case "item.update": {
      const keys = Object.keys(step.patch);
      if (keys.every((k) => k === "at" || k === "row" || k === "path")) return `Moved ${name(step.id)}.`;
      if (keys.includes("mix")) return `Changed the mix in ${name(step.id)}.`;
      if (keys.includes("look")) return `Changed how ${name(step.id)} looks.`;
      return `Changed ${name(step.id)}.`;
    }
    case "items.replace":
      return step.items.length ? "Replaced the design." : "Started the design over.";
    case "land.set":
      if (step.image && step.widthM !== undefined) return "Set the scale of the picture.";
      if (step.boundary === null) return "Cleared the property line.";
      if (step.boundary) return "Changed the property line.";
      if (step.boundarySoft !== undefined) return step.boundarySoft ? "The line is drawn as a flowing curve." : "The line is drawn with its true corners.";
      if (step.ecoregion !== undefined) return "Changed the bioregion.";
      return "Changed the land.";
    default:
      return "";
  }
}

/** What stayed when a change to the land was taken back, because someone is already bringing plants for it, in my own words. */
export function keptWords(names: string[]): string {
  const list = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  if (!list.length) return "";
  const named = list.length === 1 ? list[0] : list.length <= 3 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : `${list.slice(0, 2).join(", ")} and ${list.length - 2} more`;
  const Named = named.charAt(0).toUpperCase() + named.slice(1);
  return list.length === 1 ? `${Named} stays as it is, because someone is already bringing plants for it.` : `${Named} stay as they are, because someone is already bringing plants for them.`;
}
