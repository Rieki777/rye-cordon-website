/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "What is it?" A food forest plant is placed by its layer first and named
 * right after. Tapping a suggestion sets the plant and its name in one step.
 * Typing your own sets only the name and leaves the plant empty, so a plant
 * the library has never heard of is welcome.
 */

import { useState } from "react";
import { Button, Field } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { layerInfo, type Item, type Land } from "@shared/wedding/types";
import { clipLabel, plantsForLayerHere } from "./helpers";

export interface WhatIsItProps {
  item: Item;
  land: Land;
  onDone: () => void;
}

export default function WhatIsIt({ item, land, onDone }: WhatIsItProps) {
  const { act } = useWedding();
  const [text, setText] = useState("");
  const layer = layerInfo(item.layer);
  const suggestions = plantsForLayerHere(item.layer ?? 2, land);

  const choose = async (plantId: string, name: string) => {
    const r = await act({ step: "item.update", id: item.id, patch: { plantId, label: clipLabel(name) } });
    if (r) onDone();
  };
  const own = async () => {
    const label = clipLabel(text.trim());
    if (!label) return;
    const r = await act({ step: "item.update", id: item.id, patch: { label } });
    if (r) onDone();
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">
        You placed a {layer ? layer.name.toLowerCase() : "plant"}. {layer ? `Plants of this layer: ${layer.hint}.` : ""}
      </p>
      {suggestions.length ? (
        <div role="group" aria-label="Plants that suit your land" className="flex flex-wrap gap-2">
          {suggestions.map((p) => (
            <button
              key={p.id}
              type="button"
              className="wr-seg-btn"
              onClick={() => void choose(p.id, p.name)}
            >
              {p.name}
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
        <Field label="Or say what it is in your own words" hint="A plant of your own, like a tree you already love." value={text} maxLength={120} autoComplete="off" onChange={(e) => setText(e.target.value)} />
        <div className="wr-btnrow">
          <Button type="submit" disabled={!text.trim()}>
            Save its name
          </Button>
          <Button variant="quiet" onClick={onDone}>
            Name it later
          </Button>
        </div>
      </form>
    </div>
  );
}
