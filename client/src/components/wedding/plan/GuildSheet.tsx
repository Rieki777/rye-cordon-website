/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Want the apple guild?" A sheet that shows a tree with a ring of helpers
 * around it. Each helper has one job, with a plain sentence on why it helps
 * and an honest word for how well that is shown. Tap a choice for each, or
 * skip it, then plant the whole ring with one step. After that the helpers are
 * ordinary items on the map and in the list.
 *
 * The ring in the sheet is a small drawing made here. Nothing new is drawn on
 * the map. "Save this guild as a stamp" keeps the picks in this browser, so the
 * next tree of the same kind offers them first. It is a convenience, never
 * part of the design.
 */

import { useMemo, useState } from "react";
import { Button, Notice, Sheet } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { guildFor, guildItems, pickedCount, applyStamp, defaultPicks, stampOf, STRENGTH_NOTE, type Guild, type Picks } from "@shared/wedding/guilds";
import { compassVector } from "@shared/wedding/land";
import { plantById } from "@shared/wedding/plants";
import type { Step } from "@shared/wedding/steps";
import type { Item, Land, Plan } from "@shared/wedding/types";

/* ---------------- the stamp, kept in this browser ---------------- */

const stampKey = (plantId: string) => `wr-guild-stamp-${plantId}`;

/** The guild a person saved for this kind of tree, or null. Never throws. */
export function readStamp(plantId: string | undefined): Picks | null {
  if (!plantId) return null;
  try {
    const raw = window.localStorage.getItem(stampKey(plantId));
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const out: Picks = {};
    for (const [k, id] of Object.entries(v as Record<string, unknown>)) {
      if (id === null || typeof id === "string") (out as Record<string, string | null>)[k] = id;
    }
    return out;
  } catch {
    return null;
  }
}

/** Keep a guild's picks for the next tree of this kind. Returns false where the browser keeps nothing. */
export function writeStamp(plantId: string | undefined, picks: Picks): boolean {
  if (!plantId) return false;
  try {
    window.localStorage.setItem(stampKey(plantId), JSON.stringify(picks));
    return true;
  } catch {
    return false;
  }
}

/** The one step that plants a whole guild. Null when nothing is picked. */
export function guildStep(guild: Guild, picks: Picks, item: Item, land: Land): Step | null {
  const items = guildItems(guild, picks, item, land);
  return items.length ? { step: "item.addMany", items } : null;
}

/* ---------------- the drawing of the ring ---------------- */

const SIZE = 240;
const MID = SIZE / 2;
const REACH = 90;

function Ring({ guild, picks, center, plan }: { guild: Guild; picks: Picks; center: Item; plan: Plan }) {
  const items = useMemo(() => guildItems(guild, picks, center, plan.land), [guild, picks, center, plan.land]);
  const at = center.at ?? { x: 0, y: 0 };
  const scale = REACH / Math.max(0.5, guild.radiusM);
  const px = (p: { x: number; y: number }) => ({ x: MID + (p.x - at.x) * scale, y: MID + (p.y - at.y) * scale });
  const sun = compassVector(plan.land.hemisphere === "N" ? "S" : "N", plan.land.upIs);
  const tree = plantById(center.plantId)?.colors.leaf ?? "#6e9a4b";
  const numberOf = (plantId: string | undefined) => {
    const i = guild.slots.findIndex((s) => picks[s.job] === plantId && !s.have);
    return i < 0 ? "" : String(i + 1);
  };
  const label = `A drawing of the ${guild.centerName} in the middle with ${items.length} ${items.length === 1 ? "helper" : "helpers"} around it, inside the edge of its crown.`;
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[260px]">
      <circle cx={MID} cy={MID} r={REACH} fill="#e4edd6" stroke="#b9a77f" strokeWidth={1.5} strokeDasharray="5 4" />
      {items.map((it, k) => {
        const plant = plantById(it.plantId);
        const color = plant?.colors.leaf ?? "#4f7a3a";
        const c = px(it.at ?? at);
        if (it.area) {
          const w = it.area.w * scale;
          const h = it.area.h * scale;
          return <rect key={k} x={c.x - w / 2} y={c.y - h / 2} width={w} height={h} rx={6} fill={color} fillOpacity={0.35} stroke={color} strokeWidth={1.5} />;
        }
        return null;
      })}
      <circle cx={MID} cy={MID} r={13} fill={tree} stroke="#2f5236" strokeWidth={2} />
      {items.map((it, k) => {
        if (it.area) return null;
        const plant = plantById(it.plantId);
        const color = plant?.colors.leaf ?? "#4f7a3a";
        const a = px(it.at ?? at);
        const n = numberOf(it.plantId);
        const dots = it.row ? [a, px(it.row)] : [a];
        if (it.row) {
          const b = px(it.row);
          dots.splice(1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
        return (
          <g key={k}>
            {dots.map((d, j) => (
              <circle key={j} cx={d.x} cy={d.y} r={it.row ? 7 : 11} fill="#fffdf6" stroke={color} strokeWidth={3} />
            ))}
            {n ? (
              <text x={dots[Math.floor(dots.length / 2)].x} y={dots[Math.floor(dots.length / 2)].y + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#2b2419">
                {n}
              </text>
            ) : null}
          </g>
        );
      })}
      <g>
        <circle cx={MID + sun.x * (REACH + 16)} cy={MID + sun.y * (REACH + 16)} r={12} fill="#fff4c9" stroke="#b8741a" strokeWidth={2} />
        <text x={MID + sun.x * (REACH + 16)} y={MID + sun.y * (REACH + 16) + 3} textAnchor="middle" fontSize={9} fill="#2b2419">
          sun
        </text>
      </g>
    </svg>
  );
}

/* ---------------- the sheet ---------------- */

export interface GuildSheetProps {
  item: Item | null;
  plan: Plan;
  open: boolean;
  onClose: () => void;
  /** the guild went onto the land: how many helpers */
  onPlanted: (count: number, tree: Item) => void;
}

export default function GuildSheet({ item, plan, open, onClose, onPlanted }: GuildSheetProps) {
  const guild = useMemo(() => (item ? guildFor(item, plan.land, { items: plan.items }) : null), [item, plan.land, plan.items]);
  return (
    <Sheet open={open && !!item && !!guild} onClose={onClose} title={guild ? `The ${guild.centerName} guild` : "A guild"}>
      {item && guild ? <Body key={item.id} item={item} plan={plan} guild={guild} onClose={onClose} onPlanted={onPlanted} /> : null}
    </Sheet>
  );
}

function Body({ item, plan, guild, onClose, onPlanted }: { item: Item; plan: Plan; guild: Guild; onClose: () => void; onPlanted: GuildSheetProps["onPlanted"] }) {
  const { act } = useWedding();
  const [begin] = useState(() => applyStamp(guild, readStamp(guild.plantId)));
  const [picks, setPicks] = useState<Picks>(begin.picks);
  const [fromStamp, setFromStamp] = useState(begin.used > 0);
  const [saved, setSaved] = useState<null | "kept" | "none">(null);
  const [busy, setBusy] = useState(false);

  const count = pickedCount(guild, picks);
  const choose = (job: string, id: string | null) => {
    setPicks({ ...picks, [job]: id });
    setSaved(null);
  };
  const plant = async () => {
    const step = guildStep(guild, picks, item, plan.land);
    if (!step) return;
    setBusy(true);
    const r = await act(step);
    setBusy(false);
    if (r) {
      onPlanted(step.step === "item.addMany" ? step.items.length : 0, item);
      onClose();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">
        A guild is a tree with a ring of helpers at its foot, each with a job. Choose one for each job, or skip it. I will set them inside the edge of the tree's crown as it will be when grown, planted in a later season.
      </p>
      {fromStamp ? (
        <Notice tone="good" title={false}>
          These are the helpers you used last time for {guild.plantId ? "this kind of tree" : "a tree like this"}. Change any of them.
          <div className="mt-2">
            <Button
              variant="outline"
              onClick={() => {
                setPicks(defaultPicks(guild));
                setFromStamp(false);
              }}
            >
              Use my suggestions instead
            </Button>
          </div>
        </Notice>
      ) : null}
      {guild.note ? (
        <Notice tone="care" title={false}>
          {guild.note}
        </Notice>
      ) : null}

      <figure className="m-0 flex flex-col gap-1">
        <Ring guild={guild} picks={picks} center={item} plan={plan} />
        <figcaption className="text-center text-[13px] text-[var(--wr-soft)]">The tree is in the middle. The dashed edge is how wide its crown will be. The sun is on the side marked.</figcaption>
      </figure>

      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {guild.slots.map((s, i) => {
          const chosen = picks[s.job] ?? null;
          return (
            <li key={s.job}>
              <fieldset className="m-0 flex min-w-0 flex-col gap-2 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-card)] p-3">
                <legend className="flex items-center gap-2 px-1 font-semibold">
                  <span aria-hidden className="inline-flex h-6 w-6 flex-none items-center justify-center rounded-full border-2 border-[var(--wr-leaf)] text-xs">
                    {i + 1}
                  </span>
                  {s.title}
                  {s.optional ? <span className="wr-chip">If you like</span> : null}
                  {s.temporary ? <span className="wr-chip">For a few years</span> : null}
                </legend>
                <p className="m-0 text-[15px]">{s.why}</p>
                <p className="m-0 text-[13px] text-[var(--wr-soft)]">
                  <span className="wr-chip wr-chip-gold mr-2">{s.strength}</span>
                  {STRENGTH_NOTE[s.strength]}
                </p>
                {s.have ? (
                  <p className="m-0 text-[15px] text-[var(--wr-river-deep)]">Already here: {plan.items.find((x) => x.id === s.have)?.label ?? "a helper"}.</p>
                ) : (
                  <div role="group" aria-label={`Choose for: ${s.title}`} className="flex flex-wrap gap-2">
                    {s.candidates.map((id) => {
                      const p = plantById(id);
                      if (!p) return null;
                      return (
                        <button key={id} type="button" className="wr-seg-btn" aria-pressed={chosen === id} onClick={() => choose(s.job, id)}>
                          {p.name}
                        </button>
                      );
                    })}
                    <button type="button" className="wr-seg-btn" aria-pressed={chosen === null} onClick={() => choose(s.job, null)}>
                      Skip this one
                    </button>
                  </div>
                )}
              </fieldset>
            </li>
          );
        })}
      </ol>

      <p className="m-0 text-[13px] text-[var(--wr-soft)]">Guild suggestions come from our own library of plants for now, chosen for your climate and zone. Wild native animals visit these plants too, and do real work while they are here.</p>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={!count} onClick={() => setSaved(writeStamp(guild.plantId, stampOf(guild, picks)) ? "kept" : "none")}>
          Save this guild as a stamp
        </Button>
        <Button variant="quiet" onClick={onClose}>
          Not now
        </Button>
      </div>
      <p className="m-0 min-h-5 text-sm text-[var(--wr-river-deep)]" role="status" aria-live="polite">
        {saved === "kept" ? "Saved in this browser. The next one offers it first." : saved === "none" ? "This browser keeps nothing, so I could not save it." : ""}
      </p>

      <div className="sticky -bottom-6 -mx-1 border-t border-[var(--wr-line)] bg-[var(--wr-card)] px-1 pb-6 pt-3">
        <Button className="w-full" disabled={!count || busy} onClick={() => void plant()}>
          {count ? `Plant this guild, ${count} ${count === 1 ? "helper" : "helpers"}` : "Plant this guild"}
        </Button>
      </div>
    </div>
  );
}

/* ---------------- the quiet offer, after "What is it?" closes ---------------- */

export function GuildOffer({ name, onOpen, onDismiss }: { name: string; onOpen: () => void; onDismiss: () => void }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-gold-pale)] px-3 py-2" role="status">
      <p className="m-0 text-[15px]">Want the {name} guild? A ring of helpers for it.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={onOpen}>
          See it
        </Button>
        <Button variant="quiet" onClick={onDismiss}>
          Not now
        </Button>
      </div>
    </div>
  );
}
