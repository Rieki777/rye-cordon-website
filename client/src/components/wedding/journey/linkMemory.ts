/*
 * What this browser remembers about the links it has opened, so a closed
 * link can be answered in the right words, and a partner comes back to the
 * stage they were last on. Nothing here is the key itself: a link is
 * remembered by a short fingerprint that cannot be turned back into it.
 * Storage can be blocked or empty; then everything here simply forgets.
 */

import type { StageId } from "@shared/wedding/stages";
import type { Role } from "@shared/wedding/types";

/** The people asked into a design, who never began it and never gave an email. */
export type CircleRole = Exclude<Role, "partner">;

/** A short fingerprint of a key (FNV-1a), so the key itself is never stored. */
export function fingerprint(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const roleKey = (key: string) => `wr-link-${fingerprint(key)}`;
export const lastStageKey = (planId: string) => `wr-last-${planId}`;

interface Store {
  getItem: (k: string) => string | null;
  setItem: (k: string, v: string) => void;
}

const storage = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Remember that this key opened for someone in the circle (an elder, a household or a guest). */
export function rememberLink(key: string, role: Role, store: Store | null = storage()) {
  try {
    if (role !== "partner") store?.setItem(roleKey(key), role);
  } catch {
    /* storage can be blocked */
  }
}

/** Who this key opened for before, when it was someone in the circle. */
export function linkRole(key: string, store: Store | null = storage()): CircleRole | null {
  try {
    const r = store?.getItem(roleKey(key));
    return r === "elder" || r === "household" || r === "guest" ? r : null;
  } catch {
    return null;
  }
}

const sidKey = (sid: string) => `wr-sid-${fingerprint(sid)}`;

/**
 * Remember that this page (by a fingerprint of its address) belongs to someone
 * in the circle, and whether it is a land design, so a reload after its link
 * has closed still gets the kind closed page, never the sign-in.
 */
export function rememberPage(sid: string, role: Role, land: boolean, store: Store | null = storage()) {
  try {
    if (role !== "partner") store?.setItem(sidKey(sid), `${role}:${land ? "land" : "wedding"}`);
  } catch {
    /* storage can be blocked */
  }
}

/** Who last opened this page, when it was someone in the circle, and whether it is a land design; null when not known. */
export function pageCircle(sid: string, store: Store | null = storage()): { role: CircleRole; land: boolean } | null {
  try {
    const [role, kind] = (store?.getItem(sidKey(sid)) ?? "").split(":");
    return role === "elder" || role === "household" || role === "guest" ? { role, land: kind === "land" } : null;
  } catch {
    return null;
  }
}

/** A planting day's household or guest link shuts while the day is called off: the closed page says so. */
export const shutByCalledOff = (who: { role: CircleRole; land: boolean } | null) => !!who && who.land && who.role !== "elder";

/* ---------------- lane TRUST: designs on this device ---------------- */

/*
 * The designs a partner has opened in this browser, so a person who closed
 * the tab (on a phone, with no email given) can find their way back. Unlike
 * everything above, a record here holds the private link itself: that is its
 * whole purpose. It lives in this browser only, the list says so plainly, and
 * each design has an obvious "Forget on this device". Only a partner's design
 * is ever remembered here; an elder, a household or a guest keeps nothing but
 * the role memory above.
 */

export type DeviceKind = "wedding" | "together" | "land";

export interface DeviceDesign {
  /** the design's plan id */
  id: string;
  seat: "a" | "b";
  /** the page address part: /w/<sid> */
  sid: string;
  title: string;
  kind: DeviceKind;
  /** ISO time it was last opened here */
  lastOpened: string;
  /** the private link's key: /w#<key> */
  key: string;
  /** the person pressed "I have kept it" on the first-link card, or saw the link when the design was made */
  kept?: boolean;
}

export const DEVICE_KEY = "wr-designs";
/** more than this and the oldest are let go */
export const DEVICE_MAX = 30;

const isRecord = (r: unknown): r is DeviceDesign => {
  if (!r || typeof r !== "object") return false;
  const d = r as Record<string, unknown>;
  return (
    typeof d.id === "string" &&
    (d.seat === "a" || d.seat === "b") &&
    typeof d.sid === "string" &&
    typeof d.title === "string" &&
    (d.kind === "wedding" || d.kind === "together" || d.kind === "land") &&
    typeof d.lastOpened === "string" &&
    typeof d.key === "string" &&
    /^[A-Za-z0-9_-]{16,64}$/.test(d.key)
  );
};

function readAll(store: Store | null): DeviceDesign[] {
  try {
    const raw = store?.getItem(DEVICE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? list.filter(isRecord) : [];
  } catch {
    return [];
  }
}

function writeAll(list: DeviceDesign[], store: Store | null) {
  try {
    store?.setItem(DEVICE_KEY, JSON.stringify(list.slice(0, DEVICE_MAX)));
  } catch {
    /* storage can be blocked or full */
  }
}

const newestFirst = (a: DeviceDesign, b: DeviceDesign) => b.lastOpened.localeCompare(a.lastOpened);

/** The designs remembered in this browser, the last opened first. */
export function deviceDesigns(store: Store | null = storage()): DeviceDesign[] {
  return readAll(store).sort(newestFirst);
}

/** One design as this browser remembers it, for this seat. */
export function deviceDesign(id: string, seat: "a" | "b", store: Store | null = storage()): DeviceDesign | null {
  return readAll(store).find((d) => d.id === id && d.seat === seat) ?? null;
}

/** Remember a design, or bring what is remembered up to date. `kept` once true stays true. */
export function rememberDesign(rec: Omit<DeviceDesign, "kept"> & { kept?: boolean }, store: Store | null = storage()) {
  const all = readAll(store);
  const old = all.find((d) => d.id === rec.id && d.seat === rec.seat);
  const next: DeviceDesign = { ...old, ...rec, kept: !!(old?.kept || rec.kept) };
  if (!next.kept) delete next.kept;
  writeAll([next, ...all.filter((d) => d !== old)].sort(newestFirst), store);
}

/** Change what is remembered of a design that is already remembered; nothing when it is not. */
export function touchDesign(id: string, seat: "a" | "b", patch: Partial<Omit<DeviceDesign, "id" | "seat">>, store: Store | null = storage()): boolean {
  const all = readAll(store);
  const old = all.find((d) => d.id === id && d.seat === seat);
  if (!old) return false;
  const next = { ...old, ...patch, kept: !!(old.kept || patch.kept) } as DeviceDesign;
  if (!next.kept) delete next.kept;
  writeAll(all.map((d) => (d === old ? next : d)), store);
  return true;
}

/** Where "You have begun" is kept for this tab, so a reload finds it (pages/wedding/New.tsx): both names, the first words and the page's short name. */
export const JUST_MADE = "wr-just-made";

/** Forget a design in this browser (every seat of it, or one). The design itself is not touched. */
export function forgetDesign(id: string, seat?: "a" | "b", store: Store | null = storage()) {
  // "You have begun" is kept for a reload (pages/wedding/New.tsx), with the names and the first words: Back must not show it again
  try {
    window.sessionStorage.removeItem(JUST_MADE);
  } catch {
    /* no browser, or storage is blocked */
  }
  writeAll(readAll(store).filter((d) => !(d.id === id && (!seat || d.seat === seat))), store);
}

/**
 * lane SEC3: end this browser's sessions for these pages. The server clears
 * their cookies, so a design forgotten here no longer opens from the
 * browser's history. True when the server said so.
 */
export async function signOutHere(sids: string[]): Promise<boolean> {
  const list = Array.from(new Set(sids.filter((s) => /^[A-Za-z0-9_-]{10}$/.test(s))));
  if (!list.length) return true;
  try {
    const res = await fetch("/api/w/leave", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sids: list }) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Forget whatever was remembered under this page address (a design that is gone). */
export function forgetBySid(sid: string, store: Store | null = storage()) {
  if (!sid) return;
  writeAll(readAll(store).filter((d) => d.sid !== sid), store);
}

/** Forget whatever was remembered with this key (a link that no longer opens anything). */
export function forgetByKey(key: string, store: Store | null = storage()) {
  if (!key) return;
  writeAll(readAll(store).filter((d) => d.key !== key), store);
}

/** The kind of a design, as the list names it. */
export const deviceKind = (plan: { kind?: string; couple: { together?: boolean } }): DeviceKind => (plan.kind === "land" ? "land" : plan.couple.together ? "together" : "wedding");

/** Remember the stage a partner is on, for the next time they open their link. */
export function rememberStage(planId: string, stage: StageId, store: Store | null = storage()) {
  try {
    store?.setItem(lastStageKey(planId), stage);
  } catch {
    /* storage can be blocked */
  }
}

/** The stage a partner was last on in this design, when it is still one of theirs. */
export function lastStage(planId: string, allowed: readonly StageId[], store: Store | null = storage()): StageId | null {
  try {
    const s = store?.getItem(lastStageKey(planId));
    return s && (allowed as readonly string[]).includes(s) ? (s as StageId) : null;
  } catch {
    return null;
  }
}

