/*
 * What this phone remembers about settlements (lane SETTLE), so a person can
 * find their way back: the settlements it opened (by the session's short
 * name, never the link itself), the design this phone joined each one with
 * (by the design page's short name), and the design a settlement was begun
 * from. Storage can be blocked or empty: then it simply forgets, and the pages
 * still work from a pasted link, and from what the server can tell from a
 * design's own session (`/mine`).
 *
 * The designs offered for joining are the ones in "Your designs on this
 * device" (journey/linkMemory.ts, the one list), with the few older entries
 * this file once kept on its own (`wr-settle-designs`) read once more so
 * nothing a person already opened here is lost.
 */

import { deviceDesigns } from "@/components/wedding/journey/linkMemory";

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

const SETTLEMENTS = "wr-settle-here";
/** the older, separate list of designs: read only, so entries made before the one list are still offered */
const OLD_DESIGNS = "wr-settle-designs";
const MAX = 20;
const SID = /^[A-Za-z0-9_-]{10}$/;

export interface SettlementHere {
  /** the session's short name (the X-Settlement header); empty when this phone only knows it through a design */
  ssid: string;
  id: string;
  name: string;
  kind: "keeper" | "invite" | "member";
  /** the design this phone joined it with (its page's short name) */
  w?: string;
  /** the design it was begun from, for a keeper */
  from?: string;
}

export interface DesignHere {
  /** the design page's short name (the X-Wedding header) */
  sid: string;
  title: string;
}

function read<T>(key: string, store: Store | null): T[] {
  try {
    const v = JSON.parse(store?.getItem(key) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}
function write<T>(key: string, list: T[], store: Store | null) {
  try {
    store?.setItem(key, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* storage can be blocked */
  }
}

export const settlementsHere = (store: Store | null = storage()) => read<SettlementHere>(SETTLEMENTS, store).filter((s) => s && typeof s.ssid === "string" && typeof s.id === "string");

export function rememberSettlement(s: SettlementHere, store: Store | null = storage()) {
  // a keeper's link outranks an invitation to the same settlement, and either outranks knowing it through a design
  const list = settlementsHere(store);
  const had = list.find((x) => x.id === s.id);
  const rank = { keeper: 2, invite: 1, member: 0 } as const;
  const keepOld = !!had && rank[had.kind] > rank[s.kind];
  const kind = keepOld ? had!.kind : s.kind;
  const ssid = keepOld || !s.ssid ? (had?.ssid ?? s.ssid) : s.ssid;
  const w = s.w ?? had?.w;
  const from = s.from ?? had?.from;
  write(SETTLEMENTS, [{ ...s, kind, ssid, ...(w ? { w } : {}), ...(from ? { from } : {}) }, ...list.filter((x) => x.id !== s.id)], store);
}

/** The design this phone joined a settlement with: kept on join, and taken away on leaving. */
export function rememberJoined(id: string, w: string | null, store: Store | null = storage()) {
  const list = settlementsHere(store);
  const had = list.find((x) => x.id === id);
  if (!had) return;
  const { w: _old, ...rest } = had;
  write(SETTLEMENTS, list.map((x) => (x.id === id ? { ...rest, ...(w ? { w } : {}) } : x)), store);
}

export const joinedWith = (id: string, store: Store | null = storage()): string | null => {
  const w = settlementsHere(store).find((x) => x.id === id)?.w;
  return w && SID.test(w) ? w : null;
};

export const begunFrom = (id: string, store: Store | null = storage()): string | null => {
  const f = settlementsHere(store).find((x) => x.id === id)?.from;
  return f && SID.test(f) ? f : null;
};

export function forgetSettlement(id: string, store: Store | null = storage()) {
  write(SETTLEMENTS, settlementsHere(store).filter((x) => x.id !== id), store);
}

/**
 * A settlement that did not open for this asker is forgotten, unless this browser holds another way in: an old
 * address, or a design that has left, must never cost a keeper the keepers' session kept here.
 */
export function forgetUnopened(id: string, ssid: string | null | undefined, store: Store | null = storage()) {
  const had = settlementsHere(store).find((x) => x.id === id);
  if (had && (!had.ssid || had.ssid === ssid)) forgetSettlement(id, store);
}

/**
 * The server said which settlements the design `sid` is in. The ones this browser still ties to it, and which are not
 * among them, were left, closed, or took it out: one known only through the design is forgotten, and a keeper's loses
 * the tie. An invitation keeps its tie, so its page can still say that the land was taken out (Settlement.tsx).
 * Answers with the ids that are no longer this design's, so a list can leave them out.
 */
export function noLongerIn(sid: string, ids: string[], store: Store | null = storage()): string[] {
  const out = settlementsHere(store).filter((h) => h.w === sid && !ids.includes(h.id));
  for (const h of out) {
    if (h.kind === "member") forgetSettlement(h.id, store);
    else if (h.kind === "keeper") rememberJoined(h.id, null, store);
  }
  return out.filter((h) => h.kind !== "keeper").map((h) => h.id);
}

/* ---- how far this browser has read each settlement, by the server's own clock ---- */
const SEEN = "wr-settle-seen";
interface Seen {
  id: string;
  at: string;
}
export const seenUpTo = (id: string, store: Store | null = storage()): string | null => read<Seen>(SEEN, store).find((x) => x?.id === id && typeof x.at === "string")?.at ?? null;
export function rememberSeen(id: string, at: string, store: Store | null = storage()) {
  write(SEEN, [{ id, at }, ...read<Seen>(SEEN, store).filter((x) => x && x.id !== id)], store);
}

/**
 * Designs opened since this page was loaded that no list here could keep: opened by a sign-in link (it carries no
 * key), or where the browser blocks storage. Held only until the page is loaded again.
 */
let openedNow: DesignHere[] = [];
export function rememberOpened(d: DesignHere) {
  if (!designsHere().some((x) => x.sid === d.sid)) openedNow = [d, ...openedNow];
}

/** The designs this phone holds as their partner: any just opened, "Your designs on this device", then any older entries. */
export function designsHere(store: Store | null = storage()): DesignHere[] {
  const out: DesignHere[] = [...openedNow];
  const seen = new Set<string>(out.map((d) => d.sid));
  const device = (() => {
    try {
      return deviceDesigns(store as never);
    } catch {
      return [];
    }
  })();
  for (const d of device) {
    if (!d || typeof d.sid !== "string" || !SID.test(d.sid) || seen.has(d.sid)) continue;
    seen.add(d.sid);
    out.push({ sid: d.sid, title: d.title });
  }
  for (const d of read<DesignHere>(OLD_DESIGNS, store)) {
    if (!d || typeof d.sid !== "string" || !SID.test(d.sid) || seen.has(d.sid)) continue;
    seen.add(d.sid);
    out.push({ sid: d.sid, title: typeof d.title === "string" ? d.title : "A design" });
  }
  return out;
}

/** A design that did not open as its partner's here: dropped from the older list (the device list keeps its own). */
export function forgetDesign(sid: string, store: Store | null = storage()) {
  openedNow = openedNow.filter((x) => x.sid !== sid);
  write(OLD_DESIGNS, read<DesignHere>(OLD_DESIGNS, store).filter((x) => x.sid !== sid), store);
}
