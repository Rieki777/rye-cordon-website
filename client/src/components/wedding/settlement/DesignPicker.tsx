/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Which of my designs? (lane SETTLE). The designs this phone has opened as
 * their partner are offered by name; any other can be opened here with its
 * private link, the way "Open my design" opens one, and is remembered on this
 * phone from then on. A link that opens a design for someone else (an elder,
 * a guest) is refused: only a design's own partners act for it.
 */

import { useState } from "react";
import { Button, ButtonRow, Field } from "@/components/wedding/kit";
import { keyFromHash, weddingApi } from "@/components/wedding/api";
import { designTitle } from "@shared/wedding/terms";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { designsHere, rememberDesign, type DesignHere } from "./memory";

export function DesignPicker({ value, onChange, legend = SETTLE_COPY.chooseDesign }: { value: string; onChange: (sid: string) => void; legend?: string }) {
  const [list, setList] = useState<DesignHere[]>(() => designsHere());
  const [link, setLink] = useState("");
  const [state, setState] = useState<"" | "opening" | "not-yours" | "no">("");

  async function open() {
    const raw = link.trim();
    const hash = raw.includes("#") ? raw.slice(raw.indexOf("#")) : raw;
    const how = keyFromHash(hash);
    if (!how) return setState("no");
    setState("opening");
    const r = await weddingApi.open(how);
    if (!r.ok) return setState("no");
    if (r.data.view.role !== "partner") return setState("not-yours");
    const d = { sid: r.data.sid, title: designTitle(r.data.view.plan) };
    rememberDesign(d);
    setList(designsHere());
    setLink("");
    setState("");
    onChange(d.sid);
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
