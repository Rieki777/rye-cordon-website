/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Which of my designs? (lane SETTLE). The designs this phone holds as their
 * partner, the same list as "Your designs on this device" on /space, are
 * offered by name; any other can be opened here with its private link, the
 * way "Open your design" opens one, and joins that same list from then on. A
 * link that opens a design for someone else (an elder, a guest) is refused:
 * only a design's own partners act for it. When nothing is chosen yet, the
 * design the settlement was begun from (`prefer`), or the only design there
 * is, is chosen already.
 */

import { useEffect, useState } from "react";
import { Button, ButtonRow, Field } from "@/components/wedding/kit";
import { keyFromHash, weddingApi } from "@/components/wedding/api";
import { deviceKind, rememberDesign } from "@/components/wedding/journey/linkMemory";
import { designTitle } from "@shared/wedding/terms";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { designsHere, rememberOpened, type DesignHere } from "./memory";

export function DesignPicker({ value, onChange, legend = SETTLE_COPY.chooseDesign, prefer }: { value: string; onChange: (sid: string) => void; legend?: string; prefer?: string | null }) {
  const [list, setList] = useState<DesignHere[]>(() => designsHere());
  const [link, setLink] = useState("");
  const [state, setState] = useState<"" | "opening" | "not-yours" | "no">("");

  // nothing chosen yet: the design it was begun from, or the only one there is
  useEffect(() => {
    if (value) return;
    const pick = prefer && list.some((d) => d.sid === prefer) ? prefer : list.length === 1 ? list[0].sid : "";
    if (pick) onChange(pick);
  }, [value, prefer, list, onChange]);

  async function open() {
    const raw = link.trim();
    const hash = raw.includes("#") ? raw.slice(raw.indexOf("#")) : raw;
    const how = keyFromHash(hash);
    if (!how) return setState("no");
    setState("opening");
    const r = await weddingApi.open(how);
    if (!r.ok) return setState("no");
    const v = r.data.view;
    if (v.role !== "partner" || !v.seat) return setState("not-yours");
    // the one list of designs on this device: a magic sign-in link carries no key, so only a key is kept there
    if ("key" in how) rememberDesign({ id: v.plan.id, seat: v.seat, sid: r.data.sid, title: designTitle(v.plan), kind: deviceKind(v.plan), lastOpened: new Date().toISOString(), key: how.key });
    // the page draws this picker in another place once a design is chosen: the new one must still know this design
    rememberOpened({ sid: r.data.sid, title: designTitle(v.plan) });
    setList(designsHere());
    setLink("");
    setState("");
    onChange(r.data.sid);
  }

  return (
    <fieldset className="m-0 mt-3 border-0 p-0">
      <legend className="wr-label">{legend}</legend>
      {list.length ? (
        <div className="mt-2 flex flex-col gap-2">
          {list.map((d) => (
            <label key={d.sid} className="wr-check" style={{ minHeight: 44 }}>
              <input type="radio" name="settle-design" value={d.sid} checked={value === d.sid} onChange={() => onChange(d.sid)} />
              <span className="wr-check-text">
                <span>{d.title}</span>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="wr-hint mt-1">{SETTLE_COPY.noDesignHere}</p>
      )}
      <details className="mt-3" open={!list.length}>
        <summary className="min-h-[44px] cursor-pointer py-2">{list.length ? "Another design" : SETTLE_COPY.openIt}</summary>
        <Field label={SETTLE_COPY.pasteLink} hint={SETTLE_COPY.pasteHint} value={link} autoComplete="off" spellCheck={false} onChange={(e) => setLink(e.target.value)} />
        <ButtonRow>
          <Button variant="outline" disabled={!link.trim() || state === "opening"} onClick={() => void open()}>
            {state === "opening" ? "Opening" : SETTLE_COPY.openIt}
          </Button>
        </ButtonRow>
        {state === "no" ? <p className="wr-error mt-2">That link did not open a design. Check it and try again.</p> : null}
        {state === "not-yours" ? <p className="wr-error mt-2">That link opens a design for someone asked in. Only a design's own people can bring it here.</p> : null}
      </details>
    </fieldset>
  );
}
