/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Kin, and who the land is for. The two partners keep a list of their kin by
 * name (the household, guests and elders never receive it),
 * and say in their own words who this land is for. Remembrance, the
 * optional teaching on those who have gone, sits here too, with one plain
 * line to check what the law allows where they live, and a way to place a
 * remembrance tree in the design (the design stage opens with a tree chosen).
 */

import { useState, type FormEvent } from "react";
import { Button, ButtonRow, Card, Field, TextArea } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { SOURCES } from "@shared/wedding/canon";
import { ADDONS, KINFOLK, REMEMBRANCE } from "@shared/wedding/copy";
import { LIMITS } from "@shared/wedding/types";
import { designingAlone } from "@shared/wedding/terms";
import { AddonBlock } from "./AddonBlock";
import { Fold, From } from "./Fold";
import { TreeFlowButton } from "./Grove";

/** The kin's names, for the top of My Family Day. Partners only: others have no list. */
export function KinNames() {
  const { view } = useWedding();
  const kin = view.role === "partner" ? (view.after.kin ?? []) : [];
  if (kin.length === 0) return null;
  return (
    <div className="mt-2">
      <p className="wr-label m-0">{KINFOLK.onDay}</p>
      <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
        {kin.map((k) => (
          <li key={k.id} className="font-medium">
            {k.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function KinCard() {
  const { view, act, busy, error } = useWedding();
  const kin = view.after.kin ?? [];
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  // one person designing alone keeps "my kin"
  const k = designingAlone(view.plan) ? { ...KINFOLK, ...KINFOLK.alone } : KINFOLK;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const done = await act({ step: "kin.add", name: name.trim(), ...(note.trim() ? { note: note.trim() } : {}) });
    if (done) {
      setName("");
      setNote("");
    }
  }

  return (
    <Card as="section" aria-labelledby="kin-title">
      <h3 id="kin-title" className="m-0 text-lg font-medium">
        {k.title}
      </h3>
      <p className="m-0 mt-1">{k.lead}</p>
      {kin.length === 0 ? (
        <p className="m-0 mt-2" style={{ color: "var(--wr-soft)" }}>
          {KINFOLK.empty}
        </p>
      ) : (
        <ul aria-label={k.title} className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
          {kin.map((one) => (
            <li key={one.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="font-medium">{one.name}</span>
                {one.note ? <span className="wr-hint">{`, ${one.note}`}</span> : null}
              </span>
              <Button variant="quiet" disabled={busy} aria-label={`Remove ${one.name} ${k.remove}`} onClick={() => void act({ step: "kin.remove", id: one.id })}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-3">
        <Field label={KINFOLK.nameLabel} value={name} maxLength={LIMITS.name} onChange={(e) => setName(e.target.value)} required />
        <Field label={k.noteLabel} value={note} maxLength={LIMITS.name} onChange={(e) => setNote(e.target.value)} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || !name.trim()}>
            {k.add}
          </Button>
        </ButtonRow>
        {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
      </form>
      <div className="mt-3">
        <From lines={[SOURCES.kin, SOURCES.kinAlso]} />
      </div>
    </Card>
  );
}

/** Who this land is for. Partners write it. Anyone with the link can read it once it is written. */
export function ForWhom() {
  const { view, act, busy } = useWedding();
  const partner = view.role === "partner";
  const saved = view.plan.settings.forWhom?.trim() ?? "";
  const [text, setText] = useState(saved);
  const f = KINFOLK.forWhom;

  if (!partner) {
    if (!saved) return null;
    return (
      <Card as="section" id="forwhom" aria-label={f.title}>
        <h3 className="m-0 text-lg font-medium">{f.title}</h3>
        <p className="m-0 mt-1 whitespace-pre-wrap">{saved}</p>
      </Card>
    );
  }

  return (
    <Card as="section" id="forwhom" aria-labelledby="forwhom-title">
      <h3 id="forwhom-title" className="m-0 text-lg font-medium">
        {f.title}
      </h3>
      <p className="m-0 mt-1">{f.lead}</p>
      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          void act({ step: "settings.set", forWhom: text.trim() ? text.trim() : null });
        }}
      >
        <TextArea label={f.label} rows={3} maxLength={LIMITS.note} value={text} onChange={(e) => setText(e.target.value)} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || text.trim() === saved}>
            {f.save}
          </Button>
          {saved ? (
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => {
                setText("");
                void act({ step: "settings.set", forWhom: null });
              }}
            >
              {f.clear}
            </Button>
          ) : null}
        </ButtonRow>
      </form>
      <div className="mt-3">
        <From lines={[SOURCES.forWhom, SOURCES.forWhomAlso]} />
      </div>
    </Card>
  );
}

/** The address that opens the design with a remembrance tree chosen. */
export const PLACE_REMEMBRANCE = "place=remembrance";

/** The optional teaching on remembering those who have gone, with its canon panel, a line about the law, and a way to place a remembrance tree. */
export function Remembrance({ keepLabel }: { keepLabel: string }) {
  const { view, act, busy } = useWedding();
  const { href } = useStage();
  if (view.role !== "partner") return null;
  const addon = ADDONS.remembrance;
  if (!addon) return null;
  const trees = view.plan.items.filter((i) => i.remembrance);
  return (
    <Fold title={addon.title} chip="A thing to consider">
      <AddonBlock
        addon={addon}
        checked={!!view.couple?.addons.remembrance}
        onToggle={(on) => void act({ step: "addon.set", id: "remembrance", on })}
        disabled={busy}
        keepLabel={keepLabel}
        extra={<p className="m-0 font-medium">{REMEMBRANCE.law}</p>}
      />
      <div className="mt-3">
        <p className="m-0" style={{ color: "var(--wr-soft)" }}>
          {REMEMBRANCE.placeHint}
        </p>
        <ButtonRow className="!mt-2">
          {/* lane GROVE: a tree in remembrance stands in the family grove by default, with a gathering after */}
          <TreeFlowButton kind="remember" />
          <Button variant="quiet" href={`${href("design")}?${PLACE_REMEMBRANCE}`}>
            {REMEMBRANCE.place}
          </Button>
        </ButtonRow>
        {trees.length ? (
          <div className="mt-3">
            <p className="wr-label m-0">{REMEMBRANCE.placed}</p>
            <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
              {trees.map((t) => (
                <li key={t.id}>
                  <Button variant="quiet" href={href("living", t.id)} aria-label={`${REMEMBRANCE.open}: ${t.label}`}>
                    {t.label}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Fold>
  );
}
