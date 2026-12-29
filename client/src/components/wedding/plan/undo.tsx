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
import { isEdgeRow } from "@shared/wedding/land";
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
  "outline",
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
  "grove",
  "gift",
] as const satisfies readonly (keyof ItemIn)[];
type Field = (typeof FIELDS)[number];

/** The way back for a field that was empty before and has a value now. Fields with no plain empty value are left as they are. */
const EMPTY: Partial<Record<Field, unknown>> = { mix: [], windows: [], look: DEFAULT_BUILDING_LOOK, variety: "", round: "", outline: null };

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
   * (shared/wedding/land.ts, fitToLine). When nothing has changed since,
   * undo puts all of it back exactly; otherwise only the line and the gate
   * (`runLandUndo`).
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

/** Whether two lists hold the same items, field for field (who touched them and when apart). */
export function sameItems(a: Item[], b: Item[]): boolean {
  if (a.length !== b.length) return false;
  const byId = new Map(b.map((i) => [i.id, i]));
  return a.every((x) => {
    const y = byId.get(x.id);
    return !!y && FIELDS.every((f) => same(x[f], y[f]));
  });
}

/** Fields a change cannot clear once set (no empty value to send): an item that must lose one is put back whole. */
const CLEAR_ONLY = ["row", "area", "path"] as const;

/** What was changed after the change (by anyone) that the fence, laid on the line again, then moved or re-counted. */
function laterRelaid(after: Item[], current: Item[], now: Item[]): string[] {
  const was = new Map(after.map((i) => [i.id, i]));
  const then = new Map(now.map((i) => [i.id, i]));
  const out: string[] = [];
  for (const c of current) {
    const a = was.get(c.id);
    const n = then.get(c.id);
    const later = !a || FIELDS.some((f) => !same(a[f], c[f]));
    if (!later) continue;
    if (!n || !same(n.at, c.at) || !same(n.row, c.row) || n.qty !== c.qty) out.push(c.label);
  }
  return out;
}

/**
 * Whether, once the land is back, something changed that neither the change
 * nor the rule of the line touches: an item the change left alone and that is
 * not a row of the living fence, now different from before or gone, or a new
 * item that is not a row of the living fence. That is someone else's work,
 * done while the undo ran.
 */
export function changedMeanwhile(before: Item[], after: Item[], now: Item[]): boolean {
  const B = new Map(before.map((i) => [i.id, i]));
  const A = new Map(after.map((i) => [i.id, i]));
  const N = new Map(now.map((i) => [i.id, i]));
  const touched = (id: string) => {
    const b = B.get(id);
    const a = A.get(id);
    return !b || !a || FIELDS.some((f) => !same(a[f], b[f]));
  };
  for (const n of now) {
    const b = B.get(n.id);
    if (!b) {
      if (!A.has(n.id) && !isEdgeRow(n)) return true;
      continue;
    }
    if (!touched(n.id) && !isEdgeRow(n) && FIELDS.some((f) => !same(n[f], b[f]))) return true;
  }
  for (const b of before) if (!touched(b.id) && !isEdgeRow(b) && !N.has(b.id)) return true;
  return false;
}

/** A land change taken back: how far it went, and what to tell the person. */
export interface UndoOutcome {
  done: number;
  /** nothing had changed since: every item is as it stood before the change */
  exact: boolean;
  /** the land itself could not be put back */
  refused: boolean;
  /** names of rows that stay, because someone is bringing plants for them */
  kept: string[];
  /** rows the change had taken away that came back, as new rows */
  back: number;
  /** things that could not be brought back */
  lost: number;
  /** names of things someone changed after the change that the fence, laid on the line again, moved or re-counted */
  relaid: string[];
}

/**
 * Take back a change to the land. Two cases, and no merging field by field:
 *
 * - Nothing has changed since (the items are exactly as the change left them):
 *   everything goes back exactly as it was before. The rows the change added
 *   go first, then the land, then every item is set back to how it stood. Rows
 *   keep their ids, except those the change had taken away: those come back as
 *   new rows, and what was tied to them (a note, a place in the day) was let go
 *   when they were taken away and is not tied back.
 * - Something has changed since (the other partner, or this one): only the
 *   line, the frame and the gate go back, through the ordinary `land.set`, which
 *   lays the living fence along the line by the same rule as any change to it
 *   and keeps every promise and every row the couple named. Nothing else is
 *   untangled, so no one's later work can be lost to it; what that rule moved
 *   of the later work is named.
 *
 * A row a guest has promised plants for cannot be taken away; it stays and is named.
 */
export async function runLandUndo(p: UndoPlan & { land: Step; before: Item[] }, current: Item[], act: (step: Step) => Promise<ActResult>, read: () => Promise<Item[]>): Promise<UndoOutcome> {
  const after = p.after ?? current;
  const out: UndoOutcome = { done: 0, exact: sameItems(current, after), refused: false, kept: [], back: 0, lost: 0, relaid: [] };
  const name = (list: Item[], id: string) => list.find((i) => i.id === id)?.label ?? "it";
  if (!out.exact) {
    if (!(await act(p.land))) {
      out.refused = true;
      return out;
    }
    out.done++;
    out.relaid = laterRelaid(after, current, await read());
    return out;
  }
  // nothing has changed since: first the rows the change added, so the old line's fence is laid from the rows that stood there
  const had = new Set(p.before.map((i) => i.id));
  for (const it of after) {
    if (had.has(it.id)) continue;
    if (await act({ step: "item.remove", id: it.id })) out.done++;
    else out.kept.push(it.label);
  }
  if (!(await act(p.land))) {
    out.refused = true;
    return out;
  }
  out.done++;
  // then every item as it stood before: what the way back moved is set back, and what it added goes. First one more look: if
  // anything the rule does not touch changed while this ran (someone elsewhere), it is not patched over: the line is back,
  // and this becomes the other case
  const now = await read();
  if (changedMeanwhile(p.before, after, now)) {
    out.exact = false;
    out.relaid = laterRelaid(after, current, now);
    return out;
  }
  const rest = undoPlanFor(p.before, now);
  for (const id of rest.added) {
    if (await act({ step: "item.remove", id })) out.done++;
    else out.kept.push(name(now, id));
  }
  // a row, an area or a path the way back gave something that had none cannot be cleared by a change: it is put back whole
  const was = new Map(p.before.map((i) => [i.id, i]));
  const whole: Item[] = [];
  const patches: typeof rest.changed = [];
  for (const c of rest.changed) {
    const b = was.get(c.id);
    const n = now.find((i) => i.id === c.id);
    if (b && n && CLEAR_ONLY.some((f) => b[f] === undefined && n[f] !== undefined)) {
      if (await act({ step: "item.remove", id: c.id })) {
        out.done++;
        whole.push(b);
      } else out.kept.push(n.label);
    } else patches.push(c);
  }
  rest.removed.push(...whole);
  for (const c of patches) {
    if (await act({ step: "item.update", id: c.id, patch: c.patch })) {
      out.done++;
      continue;
    }
    // more plants are promised than it held before: it goes back to its place, and keeps the count it has
    const { qty, ...place } = c.patch;
    if (qty !== undefined && Object.keys(place).length && (await act({ step: "item.update", id: c.id, patch: place }))) out.done++;
    out.kept.push(name(now, c.id));
  }
  // what the change took away comes back, as new rows, tied to each other as they were
  if (rest.removed.length) {
    const here = new Set(now.map((i) => i.id));
    for (let k = 0; k < rest.removed.length; k += BULK) {
      const part = rest.removed.slice(k, k + BULK);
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
      if (await act({ step: "item.addMany", items })) {
        out.done++;
        out.back += part.length;
      } else out.lost += part.length;
    }
  }
  return out;
}

/** What taking back a change to the land did, in my own words. `taken` is what is said when it all went back. */
export function landUndoWords(r: UndoOutcome, taken: string): string {
  if (r.refused) return "I could not put the land back as it was.";
  const out: string[] = [];
  if (r.exact) {
    out.push(taken);
    if (r.back) out.push(`${r.back === 1 ? "The stretch I had taken away is back as a new row" : `The ${r.back} stretches I had taken away are back as new rows`}, so anything that was tied to ${r.back === 1 ? "it" : "them"}, such as a note, is not tied to ${r.back === 1 ? "it" : "them"} now.`);
    if (r.lost) out.push(`I could not bring back ${r.lost === 1 ? "1 thing" : `${r.lost} things`} the change had taken away.`);
  } else {
    out.push("Other changes were made since, so I put back the line and the gate and laid the living fence along the line again. What I had moved inside the line stays where it is now.");
    if (r.relaid.length) out.push(`Look over ${listWords(r.relaid)}, which ${r.relaid.length === 1 ? "was" : "were"} changed since and now ${r.relaid.length === 1 ? "stands" : "stand"} on the line again.`);
  }
  if (r.kept.length) out.push(keptWords(r.kept));
  return out.join(" ");
}

/** "the pond", "the pond and the house", "the pond, the house and 3 more". */
function listWords(names: string[]): string {
  const list = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  return list.length <= 1 ? (list[0] ?? "") : list.length <= 3 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : `${list.slice(0, 2).join(", ")} and ${list.length - 2} more`;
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
    // a family grove comes back whatever the design holds by now: added alone, a second one is refused (shared/wedding/apply.ts)
    const r = await act(item.grove ? { step: "item.addMany", items: [item] } : { step: "item.add", item });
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
