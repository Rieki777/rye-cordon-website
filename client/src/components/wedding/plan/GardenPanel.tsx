/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A garden's own panel, inside the item panel: how it grows (a mixed
 * polyculture first, a young forest garden, or rows), the plants blended in
 * it by layer with why each is there, what it gives by season, and for a young
 * forest garden the sun between the trees and how the mix changes over the
 * years. Each change is one small `item.update`. Nothing here calls fetch.
 */

import { useMemo, useState } from "react";
import { Button, Check, Notice, Select } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { gardenWords } from "@shared/wedding/polyculture";
import { GARDEN_STYLES, LIMITS, layerInfo, type Item, type Plan, type Years } from "@shared/wedding/types";
import { polycultureFor, youngForestMix } from "@shared/wedding/polyculture";
import {
  YOUNG_LEAD,
  addable,
  bySeason,
  gardenAreaM2,
  groupByLayer,
  mixRows,
  mixStep,
  mixSummary,
  stageNearest,
  treeNames,
  styleOf,
  styleStep,
  treesNear,
  treesOf,
  windowFor,
  withPlant,
  withoutPlant,
  youngStages,
} from "./garden";

const LIFE_WORD = { annual: "Annual", biennial: "Biennial", perennial: "Perennial" } as const;

const seedWord = () => `again-${Math.random().toString(36).slice(2, 8)}`;

export interface GardenPanelProps {
  item: Item;
  plan: Plan;
  /** the design stage's years control: the young forest's mix follows it */
  years: Years;
}

export default function GardenPanel({ item, plan, years }: GardenPanelProps) {
  const { act } = useWedding();
  const land = plan.land;
  const style = styleOf(item);
  const rows = useMemo(() => mixRows(item.mix, land), [item.mix, land]);
  const groups = useMemo(() => groupByLayer(rows), [rows]);
  const seasons = useMemo(() => bySeason(rows), [rows]);
  const [adding, setAdding] = useState("");
  const area = gardenAreaM2(item);
  const sizeNote = (item.mix?.length ?? 0) >= LIMITS.mix ? "A garden holds up to forty kinds of plants." : "";

  // the trees a young forest garden grows between: those near it, until you choose others
  const nearIds = useMemo(() => treesNear(item, plan.items).map((t) => t.id), [item, plan.items]);
  // the trees beside the garden come first in the list, so the ones chosen for you are in view
  const allTrees = useMemo(() => treesOf(plan.items).sort((a, b) => Number(nearIds.includes(b.id)) - Number(nearIds.includes(a.id))), [plan.items, nearIds]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const chosen = picked ?? nearIds;
  const names = useMemo(() => treeNames(allTrees), [allTrees]);
  const trees = useMemo(() => allTrees.filter((t) => chosen.includes(t.id)), [allTrees, chosen]);

  const setMix = (mix: string[]) => void act(mixStep(item.id, mix));
  const remove = (id: string) => setMix(withoutPlant(item.mix, id));
  const add = () => {
    if (!adding || (item.mix ?? []).length >= LIMITS.mix) return;
    setMix(withPlant(item.mix, adding));
    setAdding("");
  };
  /** the mix again, with a new seed: a young forest garden follows the years control */
  const again = () => {
    const seed = seedWord();
    if (style === "young-forest") return setMix(youngForestMix(land, trees, years, { areaM2: area, seed }).ids);
    setMix(polycultureFor(land, { areaM2: area, seed }).ids);
  };
  const options = useMemo(() => addable(land, item.mix), [land, item.mix]);

  const sun = style === "young-forest" ? windowFor(trees, land) : null;
  const stages = useMemo(() => (style === "young-forest" ? youngStages(land, trees, area) : []), [style, land, trees, area]);
  const near = stages.length ? stageNearest(stages, years) : null;

  return (
    <div className="mt-3 flex flex-col gap-4">
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="wr-eyebrow mb-1 p-0">How it grows</legend>
        {GARDEN_STYLES.map((s) => {
          const w = gardenWords(s);
          const id = `gs-${item.id}-${s}`;
          return (
            <label
              key={s}
              htmlFor={id}
              className="flex min-h-11 cursor-pointer gap-3 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-card)] p-3 has-[:checked]:border-[var(--wr-forest)] has-[:checked]:bg-[var(--wr-sage)]"
            >
              <input id={id} type="radio" name={`gs-${item.id}`} className="mt-1 h-5 w-5 flex-none accent-[var(--wr-forest)]" checked={style === s} onChange={() => void act(styleStep(item.id, s))} />
              <span className="min-w-0">
                <span className="block font-semibold">{w.name}</span>
                <span className="block text-[15px]">{w.line}</span>
                <span className="mt-1 block text-[13px] text-[var(--wr-soft)]">What to expect: {w.tradeOff}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      {style === "young-forest" ? (
        <section aria-labelledby={`yf-${item.id}`} className="flex flex-col gap-3">
          <h3 id={`yf-${item.id}`} className="wr-eyebrow m-0">
            The young trees it grows between
          </h3>
          {allTrees.length ? (
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">
              {trees.length ? `${trees.length} ${trees.length === 1 ? "tree is" : "trees are"} chosen. Tick or untick any.` : (nearIds.length ? "Tick the trees it grows between." : "None of the trees are near this garden. Tick the ones it grows between.")}
            </p>
          ) : null}
          {allTrees.length ? (
            <div className="flex max-h-56 flex-col gap-1 overflow-y-auto" role="group" aria-label="The young trees it grows between">
              {allTrees.map((t) => (
                <Check
                  key={t.id}
                  label={names[t.id] ?? t.label}
                  checked={chosen.includes(t.id)}
                  onChange={(e) => setPicked(e.target.checked ? [...chosen, t.id] : chosen.filter((x) => x !== t.id))}
                />
              ))}
            </div>
          ) : (
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">There are no trees on the map yet. Place a few fruit trees and I can read the sun between them.</p>
          )}
          {sun ? (
            <div className="flex flex-col gap-1">
              <Notice tone="good" title="The sun between them">
                <p className="m-0">{sun.none ? "Their crowns already shade the ground, so there is no sunny window here." : `The ground between these trees stays mostly sunny for ${sun.text}.`}</p>
                <details className="mt-1 text-[15px]">
                  <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-4">How I worked it out</summary>
                  <p className="m-0">{sun.how}</p>
                </details>
              </Notice>
            </div>
          ) : null}
          {stages.length ? (
            <div className="flex flex-col gap-2">
              <p className="m-0 text-[15px] text-[var(--wr-soft)]">{YOUNG_LEAD}</p>
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {stages.map((s) => {
                  const here = near?.years === s.years;
                  return (
                    <li key={s.years} className={`flex flex-col gap-1 rounded-xl border-[1.5px] p-3 ${here ? "border-[var(--wr-forest)] bg-[var(--wr-sage)]" : "border-[var(--wr-line)] bg-[var(--wr-card)]"}`}>
                      <p className="m-0 font-semibold">
                        {s.title}
                        {here ? " " : ""}
                        {here ? <span className="ml-2 text-[13px] font-normal text-[var(--wr-soft)]">closest to your years setting</span> : null}
                      </p>
                      {s.sameAsBefore ? (
                        <p className="m-0 text-[15px]">The ground is still bright, so it is the same mix as before.</p>
                      ) : (
                        <>
                          <p className="m-0 text-[15px]">
                            {s.mix.summary}. {s.mix.sunLovers} like open sun and {s.mix.partShade} take part shade.
                          </p>
                          <p className="m-0 text-[13px] text-[var(--wr-soft)]">{mixRows(s.mix.ids, land).map((r) => r.plant.name).join(", ")}</p>
                          <div>
                            <Button variant="outline" onClick={() => setMix(s.mix.ids)}>
                              Use the {s.years === 0 ? "day one" : `${s.years} year`} mix now
                            </Button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby={`mix-${item.id}`} className="flex flex-col gap-2">
        <h3 id={`mix-${item.id}`} className="wr-eyebrow m-0">
          What grows in it
        </h3>
        {rows.length ? (
          <>
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">{mixSummary(rows)}.</p>
            {groups.map((g) => (
              <div key={g.layer} role="group" aria-label={layerInfo(g.layer)?.name}>
                <h4 className="m-0 text-[15px] font-semibold">
                  {layerInfo(g.layer)?.name} <span className="font-normal text-[var(--wr-soft)]">({g.rows.length})</span>
                </h4>
                <ul className="m-0 flex list-none flex-col p-0">
                  {g.rows.map((r) => (
                    <li key={r.plant.id} className="flex items-start justify-between gap-2 border-t border-[var(--wr-line)] py-2 first:border-t-0">
                      <div className="min-w-0">
                        <p className="m-0 text-[15px]">
                          <span className="font-semibold">{r.plant.name}</span>
                          <span className="text-[var(--wr-soft)]"> · {LIFE_WORD[r.life]}</span>
                        </p>
                        <p className="m-0 text-[13px] text-[var(--wr-soft)]">
                          {r.reason.why}
                          {r.reason.strength ? <span className="wr-chip wr-chip-gold ml-1">{r.reason.strength}</span> : null}
                        </p>
                      </div>
                      <Button variant="quiet" className="flex-none" aria-label={`Remove ${r.plant.name} from the mix`} onClick={() => remove(r.plant.id)}>
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        ) : (
          <p className="m-0 text-[15px] text-[var(--wr-soft)]">No plants are chosen for this garden yet. I can suggest a mix that suits your land, and you can change any of it.</p>
        )}
        <div className="wr-btnrow">
          <Button variant="outline" onClick={again}>
            {rows.length ? "Suggest a mix again" : "Suggest a mix"}
          </Button>
        </div>
        {rows.length ? <p className="m-0 text-[13px] text-[var(--wr-soft)]">Each time I ask, the mix comes out a little different, so no two gardens need be the same.</p> : null}
        {options.length && !sizeNote ? (
          <div className="flex flex-col gap-2">
            <Select label="Add a plant" hint="From our library, for your climate." value={adding} onChange={(e) => setAdding(e.target.value)}>
              <option value="">Choose a plant</option>
              {[2, 3, 4, 5, 6, 7, 8].map((layer) => {
                const here = options.filter((p) => p.layer === layer);
                return here.length ? (
                  <optgroup key={layer} label={layerInfo(layer as 2)?.name}>
                    {here.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </Select>
            <div>
              <Button variant="outline" disabled={!adding} onClick={add}>
                Add to the mix
              </Button>
            </div>
          </div>
        ) : null}
        {sizeNote ? <p className="m-0 text-[13px] text-[var(--wr-soft)]">{sizeNote}</p> : null}
      </section>

      {rows.length ? (
        <section aria-labelledby={`give-${item.id}`} className="flex flex-col gap-1">
          <h3 id={`give-${item.id}`} className="wr-eyebrow m-0">
            What it gives by season
          </h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px]">
            {seasons.map((s) => (
              <li key={s.season}>
                <span className="font-semibold capitalize">{s.season}: </span>
                {s.names.length ? s.names.join(", ") : <span className="text-[var(--wr-soft)]">nothing ready in this mix</span>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
