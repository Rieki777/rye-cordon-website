/* /gift?admin=1: build a wheel, and copy the link that carries it. Loaded only when it's asked for. */

import { useMemo, useState } from "react";
import { DEFAULT_CLOSING, encodeGift, forget, gamesEach, giftFromLocation, MAX_NOTE, MAX_OPTIONS, MIN_OPTIONS, playsOf, presetHere, turnsOf, weightsOf, type GiftConfig } from "./giftLink";
import { MAX_SEEDS } from "./rules";
import { COLORS } from "./Wheel";
import WheelStage from "./WheelStage";

export default function Admin() {
  const [draft, setDraft] = useState<GiftConfig>(() => {
    const here = giftFromLocation();
    const g = here === "broken" ? presetHere() : here;
    return { ...g, options: [...g.options], notes: g.options.map((_, k) => g.notes?.[k] ?? "") };
  });
  const [said, setSaid] = useState("");
  const [preview, setPreview] = useState<{ gift: GiftConfig; n: number }>({ gift: draft, n: 0 });

  const valid = draft.options.every((o) => o.trim()) && draft.options.length >= MIN_OPTIONS;
  const clean = (): GiftConfig => ({
    ...draft,
    title: draft.title.trim() || presetHere().title,
    options: draft.options.map((o) => o.trim()),
    notes: draft.notes?.map((n) => n.trim()),
    name: draft.name?.trim() || undefined,
    closing: draft.closing?.trim() || undefined,
  });
  // one scrambled link per version of the settings, so the box and the copy button agree
  const link = useMemo(() => `${window.location.origin}${window.location.pathname}#g=${encodeGift(clean())}`, [draft]); // eslint-disable-line react-hooks/exhaustive-deps

  const setOption = (i: number, v: string) => setDraft((d) => ({ ...d, options: d.options.map((o, k) => (k === i ? v : o)) }));
  const setNote = (i: number, v: string) => setDraft((d) => ({ ...d, notes: d.options.map((_, k) => (k === i ? v : (d.notes?.[k] ?? ""))) }));
  const removeOption = (i: number) =>
    setDraft((d) => ({
      ...d,
      options: d.options.filter((_, k) => k !== i),
      notes: d.notes?.filter((_, k) => k !== i),
      weights: weightsOf(d).filter((_, k) => k !== i),
      rig: d.rig === null || d.rig === i ? null : d.rig > i ? d.rig - 1 : d.rig,
    }));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setSaid("Link copied.");
    } catch {
      setSaid("The browser blocked the copy. Select the link below and copy it.");
    }
  };

  const updatePreview = () => {
    setPreview((p) => ({ gift: clean(), n: p.n + 1 }));
    // beside the form on a wide window; under it, out of sight, on anything narrower
    setSaid(window.matchMedia("(min-width: 1080px)").matches ? "Preview updated." : "Preview updated below.");
  };

  const weights = weightsOf(draft);
  const total = weights.reduce((a, b) => a + b, 0);
  const named = (k: number) => draft.options[k] || `option ${k + 1}`;

  return (
    <div className="gf-admin">
      <section className="ex-card gf-card gf-form" aria-labelledby="gf-admin-title">
        <p className="jr-eyebrow">Admin</p>
        <h1 id="gf-admin-title" className="gf-elven gf-h2">
          Build a gift wheel
        </h1>
        <p>
          The settings live in the link you send. Change anything, then copy the link. Plain <code>{window.location.pathname}</code> always uses this page's own wheel.
        </p>

        <label>
          <span>Heading</span>
          <input value={draft.title} maxLength={80} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </label>
        <label>
          <span>Their name (added to the heading, optional)</span>
          <input value={draft.name ?? ""} maxLength={40} placeholder="Sam" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label>
          <span>Last line of the prize card</span>
          <input value={draft.closing ?? ""} maxLength={160} placeholder={DEFAULT_CLOSING} onChange={(e) => setDraft({ ...draft, closing: e.target.value })} />
        </label>
        <div className="gf-row">
          <label>
            <span>Gift id (one gift per browser, per id)</span>
            <input value={draft.id} maxLength={40} onChange={(e) => setDraft({ ...draft, id: e.target.value.replace(/[^A-Za-z0-9_-]/g, "") || "gift" })} />
          </label>
          <button type="button" className="mpe-btn mpe-btn-ghost" onClick={() => setDraft({ ...draft, id: `gift-${Math.random().toString(36).slice(2, 8)}` })}>
            New id
          </button>
        </div>

        <label className="gf-tick">
          <input type="checkbox" checked={draft.play !== false} onChange={(e) => setDraft({ ...draft, play: e.target.checked ? undefined : false })} />
          <span>Start with a small game that earns the spins (keep each prize, or give it up to spin again)</span>
        </label>
        <label className="gf-tick">
          <input type="checkbox" checked={playsOf(draft) > 1} onChange={(e) => setDraft({ ...draft, plays: e.target.checked ? 2 : 1 })} />
          <span>For two people: their seeds add up (name them "Ana &amp; Ben" above)</span>
        </label>
        <label className="gf-tick">
          <input type="checkbox" checked={gamesEach(draft) > 1} onChange={(e) => setDraft({ ...draft, both: e.target.checked })} />
          <span>
            Each person plays both games ({turnsOf(draft)} plays in all, up to {turnsOf(draft) * MAX_SEEDS} spins)
          </span>
        </label>

        <fieldset>
          <legend>
            Prizes ({draft.options.length}, from {MIN_OPTIONS} to {MAX_OPTIONS}). The filled dot is the rigged winner.
          </legend>
          <ol>
            {draft.options.map((o, i) => (
              <li key={i}>
                <input type="radio" name="rig" aria-label={`Rig the wheel to land on prize ${i + 1}`} checked={draft.rig === i} onChange={() => setDraft({ ...draft, rig: i })} />
                <i style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true" />
                <input value={o} maxLength={60} aria-label={`Prize ${i + 1}`} onChange={(e) => setOption(i, e.target.value)} />
                <button type="button" className="mpe-btn mpe-btn-ghost" onClick={() => removeOption(i)} disabled={draft.options.length <= MIN_OPTIONS} aria-label={`Remove prize ${i + 1}`}>
                  ✕
                </button>
                <textarea rows={1} maxLength={MAX_NOTE} value={draft.notes?.[i] ?? ""} placeholder="A message (optional)" aria-label={`Message if prize ${i + 1} wins`} onChange={(e) => setNote(i, e.target.value)} />
              </li>
            ))}
          </ol>
          <div className="gf-row is-center">
            <button
              type="button"
              className="mpe-btn mpe-btn-ghost"
              disabled={draft.options.length >= MAX_OPTIONS}
              onClick={() => setDraft({ ...draft, options: [...draft.options, ""], notes: [...(draft.notes ?? draft.options.map(() => "")), ""] })}
            >
              Add a prize
            </button>
            <label className="gf-tick">
              <input type="radio" name="rig" checked={draft.rig === null} onChange={() => setDraft({ ...draft, rig: null })} />
              <span>Fair spin (not rigged)</span>
            </label>
          </div>
        </fieldset>

        <p className="gf-odds">
          {draft.rig !== null ? (
            <>
              Rigged: always lands on <strong>{named(draft.rig)}</strong>.
            </>
          ) : new Set(weights).size > 1 ? (
            `Weighted (the slices look the same): ${draft.options.map((_, k) => `${named(k)} ${((weights[k] / total) * 100).toFixed(1)}%`).join(" · ")}`
          ) : (
            "Fair: every prize has the same chance."
          )}
        </p>

        <div className="gf-row is-center">
          <button type="button" className="mpe-btn mpe-btn-gold" onClick={copy} disabled={!valid}>
            Copy the link
          </button>
          <button type="button" className="mpe-btn mpe-btn-ghost" onClick={updatePreview} disabled={!valid}>
            Update the preview
          </button>
          <button
            type="button"
            className="mpe-btn mpe-btn-ghost"
            onClick={() => {
              forget(draft.id);
              setSaid(`Spins, seeds and games cleared on this browser for "${draft.id}".`);
            }}
          >
            Reset my spin here
          </button>
        </div>
        {!valid && <p>Fill in every prize (at least {MIN_OPTIONS}).</p>}
        <p role="status">{said}</p>
        <input readOnly value={valid ? link : ""} aria-label="The link to send" onFocus={(e) => e.target.select()} />
      </section>

      <section className="gf-preview" aria-label="Preview">
        <p className="gf-preview-note">Preview. Test spins aren't saved.</p>
        <WheelStage key={preview.n} gift={preview.gift} test />
      </section>
    </div>
  );
}
