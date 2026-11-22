// The posting switch, per lane (upgrades v2 item 5). The "post today" list
// (stations/17-handpost/) carries only lanes whose switch is on. Rye's call,
// set with /posting <lane> on|off and kept in app_state ("posting:<lane>").
//
// The defaults, until Rye flips one: Rye lifted the posting freeze for Regen
// Civics on 2026-11-22. Divine Union stays frozen until its look is approved
// and its bios carry the tell (KAYFABE_BIO_TELL). The Rye lane was never
// lifted, so it stays off too.
//
// Also here: the last bio that passed /bio for a Divine Union account, so the
// pre-post checklist can say the bio was checked against the tell in force now.
import type { Db } from "./db/client.ts";
import { getState, setState } from "./app-state.ts";
import { LANE_IDS, type LaneId } from "./lanes.ts";

export const DEFAULT_POSTING: Record<LaneId, boolean> = {
  "regen-civics": true,
  "divine-union": false,
  rye: false,
};

const postingKey = (lane: LaneId): string => `posting:${lane}`;

export async function postingOn(db: Db, lane: LaneId): Promise<boolean> {
  const v = await getState(db, postingKey(lane));
  return v === null ? DEFAULT_POSTING[lane] : v === "on";
}

export async function setPosting(db: Db, lane: LaneId, on: boolean): Promise<void> {
  await setState(db, postingKey(lane), on ? "on" : "off");
}

/** Every lane's switch, in LANE_IDS order. */
export async function postingStates(db: Db): Promise<Record<LaneId, boolean>> {
  const out = { ...DEFAULT_POSTING };
  for (const lane of LANE_IDS) out[lane] = await postingOn(db, lane);
  return out;
}

/** A passing /bio check: when, and the tell it passed against (a changed tell makes it stale). */
export type BioCheck = { at: string; tell: string };

/** account: the platform account it was checked for, or null for the lane as a whole. */
const bioKey = (lane: LaneId, account: string | null): string => `bio_ok:${lane}${account ? `:${account}` : ""}`;

export async function recordBioCheck(db: Db, lane: LaneId, account: string | null, check: BioCheck): Promise<void> {
  await setState(db, bioKey(lane, account), JSON.stringify(check));
}

/** The passing check for this account, else the lane-wide one, else null. */
export async function bioCheckFor(db: Db, lane: LaneId, account: string): Promise<BioCheck | null> {
  for (const key of [bioKey(lane, account), bioKey(lane, null)]) {
    const v = await getState(db, key);
    if (!v) continue;
    try {
      const parsed = JSON.parse(v) as BioCheck;
      if (typeof parsed.at === "string" && typeof parsed.tell === "string") return parsed;
    } catch {
      // A value that can't be read is no check.
    }
  }
  return null;
}
