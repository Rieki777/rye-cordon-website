/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The Layers control: one toggle for each food forest layer
 * that the plan really has plants in, with how many. Turning one off hides
 * those plants from the map so you can see what is underneath. It is a way of
 * looking, kept in this browser tab only. It is never saved to the plan.
 */

import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/wedding/kit";
import { LAYERS, type Layer } from "@shared/wedding/types";

export interface LayerToggleInfo {
  id: Layer;
  name: string;
  count: number;
}

/** The layers that have plants, in layer order, with their counts. */
export function presentLayers(counts: Record<Layer, number>): LayerToggleInfo[] {
  return LAYERS.filter((l) => (counts[l.id] ?? 0) > 0).map((l) => ({ id: l.id, name: l.name, count: counts[l.id] }));
}

/** What a toggle is called to a screen reader: "Show shrub, 14 plants". */
export const toggleName = (l: LayerToggleInfo) => `Show ${l.name.toLowerCase()}, ${l.count} ${l.count === 1 ? "plant" : "plants"}`;

const key = (id: string) => `wr-hidden-layers-${id}`;

function read(id: string): Layer[] {
  try {
    const raw = window.sessionStorage.getItem(key(id));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list.filter((n) => typeof n === "number" && n >= 1 && n <= 9) as Layer[]) : [];
  } catch {
    return [];
  }
}

/** The layers turned off, kept for this tab only. Where the browser keeps nothing, they last until you leave the screen. */
export function useHiddenLayers(planId: string): [Layer[], (next: Layer[]) => void] {
  const [hidden, setHidden] = useState<Layer[]>([]);
  useEffect(() => setHidden(read(planId)), [planId]);
  const set = useCallback(
    (next: Layer[]) => {
      setHidden(next);
      try {
        if (next.length) window.sessionStorage.setItem(key(planId), JSON.stringify(next));
        else window.sessionStorage.removeItem(key(planId));
      } catch {
        /* private browsing: the choice just is not remembered */
      }
    },
    [planId],
  );
  return [hidden, set];
}

export interface LayerTogglesProps {
  layers: LayerToggleInfo[];
  hidden: Layer[];
  onToggle: (layer: Layer, show: boolean) => void;
  onShowAll: () => void;
}

export default function LayerToggles({ layers, hidden, onToggle, onShowAll }: LayerTogglesProps) {
  if (!layers.length) return null;
  const off = layers.filter((l) => hidden.includes(l.id)).length;
  return (
    <div role="group" aria-label="Layers" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="wr-label m-0" aria-hidden>
          Layers
        </p>
        {off > 0 ? (
          <Button variant="quiet" onClick={onShowAll}>
            Show all
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {layers.map((l) => {
          const shown = !hidden.includes(l.id);
          const Icon = shown ? Eye : EyeOff;
          return (
            <button
              key={l.id}
              type="button"
              className={`wr-layer-chip inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-3 text-[15px] ${shown ? "border-[var(--wr-forest)] bg-[var(--wr-card)] text-[var(--wr-forest)]" : "border-dashed border-[var(--wr-line-strong)] bg-transparent text-[var(--wr-soft)]"}`}
              aria-pressed={shown}
              aria-label={toggleName(l)}
              onClick={() => onToggle(l.id, !shown)}
            >
              <Icon aria-hidden size={16} />
              <span aria-hidden className={shown ? "" : "line-through"}>
                {l.name} {l.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
