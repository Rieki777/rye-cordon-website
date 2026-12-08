/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "A corner for a child": the grown-ups name the child, draw the corner as a
 * named area on the map (or add it without tapping the map), may plant the
 * child's own tree in it, and can hand the phone to the child. Each corner
 * is a plain `zone` item with the child's name on it, so it moves, resizes
 * and goes away like any other area. Nothing about a child is asked beyond
 * the name.
 */

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useFold } from "./hooks";
import { Button, Card, Field, Notice } from "@/components/wedding/kit";
import { useDesignAct } from "./undo";
import type { Plan } from "@shared/wedding/types";
import { cleanChildName, cornerItem, freeCornerSpot, cornerTreeItem, cornersOf, possessive, standingIn, treeOf } from "./corner";

/** Where the idea comes from, with book and chapter. Close paraphrase, not our own claim. */
export const CORNER_SOURCE =
  "In the books, each child has a tree of their own and grows up learning on the land by tending it, and the berry bushes among the great trees are for the children (Book 4, Co-Creation: The dialogue about the fence, and On the raising of children; Book 8 part 2, Rites of Love (the chapter on the birth)). The books say a grown child later designs a domain of their own. A corner of their own is my way of holding that here.";

export const CORNER_NAME_HINT = "A first name or a pet name is enough. Everyone who can open this design will see it. I ask nothing else about a child.";

export interface CornerPanelProps {
  plan: Plan;
  /** the grown-up wants to tap the corner's place on the map */
  onPickSpot: (name: string) => void;
  /** hand the map to the child of this corner */
  onHand: (cornerId: string) => void;
  /** show a corner on the map, as selected */
  onSelect: (id: string) => void;
  /** open a corner's details, to move or resize it */
  onEdit?: (id: string) => void;
  defaultOpen?: boolean;
}

export default function CornerPanel({ plan, onPickSpot, onHand, onSelect, onEdit, defaultOpen = false }: CornerPanelProps) {
  const act = useDesignAct();
  const corners = cornersOf(plan);
  const [open, setOpen] = useFold("corner", plan.id, defaultOpen);
  const [name, setName] = useState("");
  const [said, setSaid] = useState("");
  const clean = cleanChildName(name);
  const summary = corners.length ? `${corners.length} ${corners.length === 1 ? "corner" : "corners"}: ${corners.map((c) => c.childName).join(", ")}` : "A place of their own on the land";

  const addHere = async () => {
    const item = cornerItem(clean, freeCornerSpot(plan), plan.land);
    if (!item) return;
    const r = await act({ step: "item.add", item });
    if (r?.id) {
      setName("");
      setSaid(`${possessive(clean)} corner is on the sunny side near the home, clear of what is there. Drag it on the map to move it.`);
      onSelect(r.id);
    }
  };
  const plantTree = async (id: string) => {
    const corner = plan.items.find((i) => i.id === id);
    const item = corner ? cornerTreeItem(corner, plan) : null;
    if (!item) return setSaid("I have no tree to offer for this land yet.");
    const r = await act({ step: "item.add", item });
    if (r?.id) setSaid(`${possessive(item.childName ?? "their")} tree is in the middle of the corner.`);
  };

  return (
    <Card as="section" aria-labelledby="corner-head" className="flex flex-col gap-2">
      {/* the same header as every other card in Grow: the eyebrow and its one line inside the fold button */}
      <h2 className="m-0 font-normal">
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-between gap-3 bg-transparent p-0 text-left text-[var(--wr-ink)]"
          aria-expanded={open}
          aria-controls="corner-body"
          onClick={() => setOpen(!open)}
        >
          <span className="min-w-0">
            <span id="corner-head" className="wr-eyebrow block">
              A corner for a child
            </span>
            <span id="corner-sum" className="block text-[15px] font-normal text-[var(--wr-soft)] [font-family:var(--wr-serif)]">
              <span className="sr-only">: </span>
              {summary}
            </span>
          </span>
          <ChevronDown aria-hidden size={20} className={`mr-1.5 flex-none transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>

      {open ? (
        <div id="corner-body" className="mt-1 flex flex-col gap-3">
          <p className="m-0 text-[15px] text-[var(--wr-soft)]">{CORNER_SOURCE}</p>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (clean) onPickSpot(clean);
            }}
          >
            <Field label="Their name, or a pet name" hint={CORNER_NAME_HINT} value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
            <div className="wr-btnrow">
              <Button type="submit" disabled={!clean}>
                Draw the corner on the map
              </Button>
              <Button variant="outline" disabled={!clean} onClick={() => void addHere()}>
                Add it without the map
              </Button>
            </div>
          </form>
          {said ? (
            <p className="m-0 text-[15px] text-[var(--wr-river-deep)]" role="status">
              {said}
            </p>
          ) : null}

          {corners.map((c) => {
            const inside = standingIn(plan, c);
            const tree = treeOf(plan, c);
            const who = c.childName ?? "them";
            return (
              <div key={c.id} className="flex flex-col gap-2 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-gold-pale)] p-3">
                <p className="m-0 font-semibold">{c.label}</p>
                <p className="m-0 text-[15px] text-[var(--wr-soft)]">
                  {inside.length ? `Standing in it: ${inside.map((i) => i.label).join(", ")}.` : "Nothing stands in it yet."}
                </p>
                <div className="wr-btnrow">
                  <Button onClick={() => onHand(c.id)}>Hand the map to {who}</Button>
                  {tree ? null : (
                    <Button variant="outline" onClick={() => void plantTree(c.id)}>
                      Plant {possessive(who)} tree in it
                    </Button>
                  )}
                  <Button variant="quiet" onClick={() => (onEdit ?? onSelect)(c.id)}>
                    Move or resize it
                  </Button>
                </div>
              </div>
            );
          })}
          {corners.length ? (
            <Notice tone="good" title={false}>
              When the map is in a child's hands, anything they place stays in their corner, tagged with their name. You can move or remove it here afterward.
            </Notice>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
