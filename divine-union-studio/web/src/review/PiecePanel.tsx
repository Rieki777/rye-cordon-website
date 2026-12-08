// What a piece carries besides its cut, shared by the feed's sheet and the
// board's side panel: its chips, the package per platform (edit any field,
// turn a platform off), the hook variants and the enhanced windows, each
// with a side-by-side compare.
import { useState } from "react";
import { Button, Chip, Details } from "../ui/index.tsx";
import { Compare } from "./Compare.tsx";
import { Download } from "./Download.tsx";
import { chooseWindow, editPackage } from "./room-api.ts";
import { isLongForm, type Choice, type PieceView } from "./types.ts";

export function PieceChips({ piece }: { piece: PieceView }) {
  return (
    <>
      {piece.reopened ? (
        <p className="rr-error" role="status">
          {piece.reopened}
        </p>
      ) : null}
      {piece.blocked ? (
        <div className="rr-blocked" role="status">
          <strong>{piece.blocked.title}</strong>
          <p>{piece.blocked.text}</p>
          <Details text={piece.blocked.detail} />
        </div>
      ) : (
        (piece.problems ?? (piece.notices ?? []).map((n) => ({ text: n, detail: n }))).map((n) => (
          <div key={n.detail} className="rr-problem" role="status">
            <p className="rr-error">{n.text}</p>
            {n.detail !== n.text ? <Details text={n.detail} /> : null}
          </div>
        ))
      )}
      <div className="rr-chips">
        {piece.qc === null ? (
          <Chip>Quality checks not run yet</Chip>
        ) : piece.qc.passed && piece.qc.flags.length === 0 ? (
          <Chip tone="good">Quality checks passed</Chip>
        ) : (
          <Chip tone="bad" title={piece.qc.flags.join("; ")}>
            {piece.qcPlain?.[0] ?? piece.qc.flags[0] ?? "Quality checks failed"}
          </Chip>
        )}
        {piece.critic ? (
          <Chip tone={piece.critic.passed ? "good" : "warn"} title={piece.critic.notes.join("; ")}>
            Critic {piece.critic.score ?? ""}
            {piece.critic.passed ? "" : `: ${piece.critic.notes[0] ?? "flagged"}`}
          </Chip>
        ) : null}
        {piece.kayfabe.map((k) => (
          <Chip key={k} tone="warn" title="Kayfabe flag: shown, never blocking">
            {k}
          </Chip>
        ))}
        {piece.taste.map((k) => (
          <Chip key={k} tone="info">
            {k}
          </Chip>
        ))}
        {piece.fills.length ? <Chip tone="info">{piece.fills.length} planned fills</Chip> : null}
        {isLongForm(piece) ? <Chip tone="info">{piece.format === "longform" ? "Long-form" : `${piece.format.charAt(0).toUpperCase()}${piece.format.slice(1)}`}: its own Approve</Chip> : null}
        {piece.redoCount ? (
          <Chip>
            Version {piece.edlVersion}, Redo {piece.redoCount} of {piece.maxRedos}
          </Chip>
        ) : null}
      </div>
    </>
  );
}

function PackageFields({ piece, platform, onSaved }: { piece: PieceView; platform: PieceView["platforms"][number]; onSaved: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>(platform.fields);
  const [state, setState] = useState<string | null>(null);
  const save = async (field: string) => {
    if (!platform.packageId || draft[field] === platform.fields[field]) return;
    setState("Saving");
    try {
      await editPackage(piece.id, platform.packageId, { [field]: draft[field] ?? "" });
      setState("Saved");
      onSaved();
    } catch (err) {
      setState(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <div className="rr-fields">
      {Object.keys(platform.fields).map((field) => (
        <label key={field} className="rr-field">
          <span>{field.replace(/_/g, " ")}</span>
          <textarea
            rows={field === "description" ? 3 : 1}
            value={draft[field] ?? ""}
            disabled={!piece.waiting || !platform.packageId}
            onChange={(e) => setDraft((d) => ({ ...d, [field]: e.target.value }))}
            onBlur={() => void save(field)}
            aria-label={`${platform.label} ${field.replace(/_/g, " ")}`}
          />
        </label>
      ))}
      {platform.lint.length ? <p className="rr-error">{platform.lint.join("; ")}</p> : null}
      {state ? <p className="rr-faint">{state}</p> : null}
    </div>
  );
}

export function PiecePanel({ piece, choice, setChoice, onChanged }: { piece: PieceView; choice: Choice; setChoice: (c: Choice) => void; onChanged: () => void }) {
  const [compare, setCompare] = useState<"hooks" | string | null>(null);
  // Bumped by "Get all the files": every platform's Download starts.
  const [all, setAll] = useState(0);
  const hookPick = choice.hook ?? piece.hooks[0]?.id ?? null;
  return (
    <div className="rr-panel">
      {piece.hooks.length > 1 ? (
        <section>
          <h3>Hook</h3>
          <div className="rr-row rr-wrap">
            {piece.hooks.map((h) => (
              <Button key={h.id} variant={hookPick === h.id ? "primary" : "ghost"} aria-pressed={hookPick === h.id} disabled={!piece.waiting} onClick={() => setChoice({ ...choice, hook: h.id })}>
                {h.label}
              </Button>
            ))}
            <Button onClick={() => setCompare(compare === "hooks" ? null : "hooks")}>{compare === "hooks" ? "Close compare" : "Compare side by side"}</Button>
          </div>
          {compare === "hooks" ? (
            <Compare
              items={piece.hooks.map((h) => ({ key: h.id, label: h.label, media: h.media }))}
              picked={hookPick}
              {...(piece.waiting ? { onPick: (k: string) => setChoice({ ...choice, hook: k }) } : {})}
              pickLabel="Keep this hook"
            />
          ) : null}
        </section>
      ) : null}

      {piece.sheets && (piece.sheets.contact || piece.sheets.hooks) ? (
        <section>
          <h3>What the critic saw</h3>
          <div className="rr-row rr-wrap">
            {piece.sheets.hooks ? (
              <a href={piece.sheets.hooks} target="_blank" rel="noreferrer">
                <img className="rr-critic-sheet" src={piece.sheets.hooks} alt="Hook sheet: six frames from the first 2 seconds" loading="lazy" />
              </a>
            ) : null}
            {piece.sheets.contact ? (
              <a href={piece.sheets.contact} target="_blank" rel="noreferrer">
                <img className="rr-critic-sheet" src={piece.sheets.contact} alt="Contact sheet: a frame at each beat and every 3 seconds" loading="lazy" />
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      {piece.windows.length ? (
        <section>
          <h3>Cleanup</h3>
          {piece.windows.map((w) => (
            <div key={w.id} className="rr-window">
              <div className="rr-row rr-wrap">
                <span>{w.label}</span>
                {w.tasteItem ? <Chip tone="info">your call</Chip> : null}
                <Button variant={w.choice !== "original" ? "primary" : "ghost"} aria-pressed={w.choice !== "original"} onClick={() => void chooseWindow(piece.id, w.id, "enhanced").then(onChanged)}>
                  Enhanced
                </Button>
                <Button variant={w.choice === "original" ? "primary" : "ghost"} aria-pressed={w.choice === "original"} onClick={() => void chooseWindow(piece.id, w.id, "original").then(onChanged)}>
                  Original
                </Button>
                <Button onClick={() => setCompare(compare === w.id ? null : w.id)}>{compare === w.id ? "Close" : "Before and after"}</Button>
              </div>
              {compare === w.id ? (
                <Compare
                  items={[
                    { key: "original", label: "Before", media: w.before },
                    { key: "enhanced", label: "After", media: w.after },
                  ]}
                  picked={w.choice ?? "enhanced"}
                  onPick={(k) => void chooseWindow(piece.id, w.id, k as "enhanced" | "original").then(onChanged)}
                />
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      {piece.platforms.length ? (
        <section>
          <h3>Packages</h3>
          {piece.platforms.some((pl) => pl.packageId && choice.platforms[pl.platform] !== false) ? (
            <Button variant="primary" onClick={() => setAll((n) => n + 1)}>
              Get all the files
            </Button>
          ) : null}
          {piece.platforms.map((pl) => {
            const kept = choice.platforms[pl.platform] !== false;
            return (
              <div key={pl.platform}>
              <details className="rr-platform" open={piece.platforms.length === 1}>
                <summary>
                  <label className="rr-toggle" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={kept}
                      disabled={!piece.waiting}
                      onChange={(e) => setChoice({ ...choice, platforms: { ...choice.platforms, [pl.platform]: e.target.checked } })}
                      aria-label={`Post to ${pl.label}`}
                    />
                    {pl.label}
                  </label>
                  <span className="rr-faint">{pl.fields.title ?? ""}</span>
                </summary>
                <PackageFields piece={piece} platform={pl} onSaved={onChanged} />
              </details>
              {pl.packageId && kept ? <Download packageId={pl.packageId} label={pl.label} start={all} /> : null}
              </div>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}
