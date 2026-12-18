// A platform's files, from the Package sheet (QA B1): one tap asks the
// server for the zip (POST /api/packages/:id/zip), the page asks again every
// few seconds while it is made (202), and then shows a link Rye taps. A
// real link, never a window a script opens after an await: iOS Safari
// blocks those.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../ui/index.tsx";
import { zipPackage } from "./room-api.ts";

/** How often the page asks while a zip is being made, and for how long. */
export const ZIP_POLL_MS = 3000;
const ZIP_GIVE_UP_MS = 10 * 60_000;

type State = { kind: "idle" } | { kind: "waiting" } | { kind: "ready"; url: string } | { kind: "failed"; why: string };

export function Download({ packageId, label, start = 0 }: { packageId: string; label: string; start?: number }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const ask = useCallback(
    async (since: number) => {
      try {
        const r = await zipPackage(packageId);
        if (!live.current) return;
        if (r.url) return setState({ kind: "ready", url: r.url });
        if (Date.now() - since > ZIP_GIVE_UP_MS) return setState({ kind: "failed", why: "The files are taking longer than usual. Try again in a few minutes." });
        setState({ kind: "waiting" });
        timer.current = setTimeout(() => void ask(since), ZIP_POLL_MS);
      } catch (err) {
        if (live.current) setState({ kind: "failed", why: err instanceof Error ? err.message : String(err) });
      }
    },
    [packageId],
  );
  const go = useCallback(() => {
    setState({ kind: "waiting" });
    void ask(Date.now());
  }, [ask]);

  // "Get all the files" starts every platform at once.
  useEffect(() => {
    if (start > 0) go();
  }, [start, go]);

  if (state.kind === "ready") {
    return (
      <a className="rr-btn rr-btn-primary rr-download" href={state.url} download rel="noreferrer">
        Save the {label} files
      </a>
    );
  }
  return (
    <div className="rr-download-row">
      {state.kind === "waiting" ? (
        <p className="rr-faint" role="status">
          Getting the {label} files ready
        </p>
      ) : (
        <Button onClick={go}>Download {label} files</Button>
      )}
      {state.kind === "failed" ? (
        <p className="rr-error" role="alert">
          {state.why}
        </p>
      ) : null}
    </div>
  );
}
