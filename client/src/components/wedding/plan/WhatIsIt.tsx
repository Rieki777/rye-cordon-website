/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "What is it?" A food forest plant is placed by its layer first and named
 * right after. Tapping a suggestion sets the plant and its name in one step.
 * Typing looks the name up in the open plant library (Permapeople.org), so
 * thousands of plants are one tap away. Typing a name and saving links the
 * plant when the name is exactly one of ours, or exactly the library's first
 * answer; any other name is kept as it is, so a plant no library has heard
 * of is welcome. The save button sits right under the field, so a long list
 * of answers never pushes it out of reach.
 */

import { useEffect, useState } from "react";
import { Button, Field, NewTab } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { useDesignAct } from "./undo";
import type { LibraryPlant } from "@shared/wedding/library";
import { layerInfo, type Item, type Land } from "@shared/wedding/types";
import { PLANTS, layerHint, plantWord } from "@shared/wedding/plants";
import { clipLabel, libraryPatch, plantsForLayerHere } from "./helpers";
import { PlantRulingChip, useRulingTags } from "./ruling";

const plain = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** A plant of our own library whose name is exactly what was typed, or none. */
export function ownMatch(typed: string): { id: string; name: string } | null {
  const t = plain(typed);
  if (!t) return null;
  const p = PLANTS.find((x) => plain(x.name) === t || plain(plantWord(x)) === t);
  return p ? { id: p.id, name: p.name } : null;
}

export interface WhatIsItProps {
  item: Item;
  land: Land;
  onDone: () => void;
}

export default function WhatIsIt({ item, land, onDone }: WhatIsItProps) {
  const { library, view } = useWedding();
  const [rulingOn] = useRulingTags(view.plan.kind);
  const act = useDesignAct();
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ q: string; plants: LibraryPlant[]; credit: string } | null>(null);
  const layer = layerInfo(item.layer);
  const suggestions = plantsForLayerHere(item.layer ?? 2, land);

  // look the typed name up once typing rests
  const q = text.trim();
  useEffect(() => {
    if (q.length < 2) {
      setFound(null);
      return;
    }
    let live = true;
    const t = window.setTimeout(() => {
      void library(q, item.layer).then((a) => {
        if (live) setFound(a.offline ? null : { q, plants: a.plants, credit: a.credit });
      });
    }, 450);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q, item.layer, library]);

  const choose = async (plantId: string, name: string) => {
    const r = await act({ step: "item.update", id: item.id, patch: { plantId, label: clipLabel(name) } });
    if (r) onDone();
  };
  const chooseFromLibrary = async (p: LibraryPlant) => {
    const r = await act({ step: "item.update", id: item.id, patch: libraryPatch(p, item.layer) });
    if (r) onDone();
  };
  const own = async () => {
    const label = clipLabel(q);
    if (!label) return;
    // an exact name is linked to its plant, so the map and the guilds know it
    const mine = ownMatch(q);
    if (mine) return choose(mine.id, mine.name);
    const first = found && found.q === q ? found.plants[0] : undefined;
    if (first && plain(first.name) === plain(q)) return chooseFromLibrary(first);
    const r = await act({ step: "item.update", id: item.id, patch: { label } });
    if (r) onDone();
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">
        You placed a {layer ? layer.name.toLowerCase() : "plant"}. {layer ? `Plants of this layer: ${layerHint(layer.id, land)}.` : ""}
      </p>
      {suggestions.length ? (
        <div role="group" aria-label="Plants that suit your land" className="flex flex-wrap gap-2">
          {suggestions.map((p) => (
            <button key={p.id} type="button" className="wr-seg-btn" onClick={() => void choose(p.id, p.name)}>
              {p.name}
              <PlantRulingChip plantId={p.id} on={rulingOn} className="ml-1.5" />
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void own();
        }}
      >
        <Field label="Or type its name" hint="I will look it up in the open plant library. A plant of your own is welcome too." value={text} maxLength={120} autoComplete="off" onChange={(e) => setText(e.target.value)} />
        <div className="wr-btnrow">
          <Button type="submit" disabled={!q}>
            Save its name
          </Button>
          <Button variant="quiet" onClick={onDone}>
            Name it later
          </Button>
        </div>
        {found && found.q === q ? (
          <div aria-live="polite" className="flex flex-col gap-2">
            {found.plants.length ? (
              <div role="group" aria-label="From the open plant library" className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
                {found.plants.map((p) => (
                  <button key={p.id} type="button" className="wr-seg-btn text-left" onClick={() => void chooseFromLibrary(p)}>
                    {p.name}
                    {p.latin ? <span className="ml-1 text-[13px] italic text-[var(--wr-soft)]">{p.latin}</span> : null}
                  </button>
                ))}
              </div>
            ) : (
              <p className="m-0 text-sm text-[var(--wr-soft)]">The library has no plant by that name. Save it in your own words.</p>
            )}
            {found.plants.length ? (
              <p className="m-0 text-[13px] text-[var(--wr-soft)]">
                {found.credit}.{" "}
                <a href="https://permapeople.org" target="_blank" rel="noopener noreferrer" className="underline">
                  Visit Permapeople
                  <NewTab />
                </a>
              </p>
            ) : null}
          </div>
        ) : null}
      </form>
    </div>
  );
}
