/*
 * What this phone remembers about settlements (lane SETTLE), so a person can
 * find their way back: the settlements it opened (by the session's short
 * name, never the link itself) and the designs whose people opened them here
 * (by the design page's short name and its title, so "Join with this design"
 * can offer them). Storage can be blocked or empty: then it simply forgets,
 * and the pages still work from a pasted link.
 */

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
const DESIGNS = "wr-settle-designs";
const MAX = 20;

export interface SettlementHere {
  /** the session's short name (the X-Settlement header) */
  ssid: string;
  id: string;
  name: string;
  kind: "keeper" | "invite";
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
  // a keeper's link outranks an invitation to the same settlement
  const list = settlementsHere(store);
  const had = list.find((x) => x.id === s.id);
  const kind = had?.kind === "keeper" && s.kind === "invite" ? "keeper" : s.kind;
  const ssid = had?.kind === "keeper" && s.kind === "invite" ? had.ssid : s.ssid;
  write(SETTLEMENTS, [{ ...s, kind, ssid }, ...list.filter((x) => x.id !== s.id)], store);
}

export function forgetSettlement(id: string, store: Store | null = storage()) {
  write(SETTLEMENTS, settlementsHere(store).filter((x) => x.id !== id), store);
}

export const designsHere = (store: Store | null = storage()) => read<DesignHere>(DESIGNS, store).filter((d) => d && typeof d.sid === "string");

export function rememberDesign(d: DesignHere, store: Store | null = storage()) {
  write(DESIGNS, [d, ...designsHere(store).filter((x) => x.sid !== d.sid)], store);
}

export function forgetDesign(sid: string, store: Store | null = storage()) {
  write(DESIGNS, designsHere(store).filter((x) => x.sid !== sid), store);
}
