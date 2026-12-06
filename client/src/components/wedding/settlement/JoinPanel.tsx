/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Join with this design" (lane SETTLE). What joining hands the settlement
 * and what it never does, in two short lists, said plainly at the moment of
 * choosing; which design; the name its people go by there, typed fresh; and
 * two choices that are off unless ticked: the picture under the map, and the
 * land on the public map if the settlement is ever listed.
 */

import { useState } from "react";
import { Button, ButtonRow, Card, Check, Field, Notice } from "@/components/wedding/kit";
import { SETTLE_LIMITS, type SettleView } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { settleApi } from "./api";
import { DesignPicker } from "./DesignPicker";
import { forgetDesign } from "./memory";

export function JoinPanel({ id, ssid, initialSid, prefer, title = SETTLE_COPY.joinTitle, onJoined }: { id: string; ssid: string; initialSid?: string; prefer?: string | null; title?: string; onJoined: (view: SettleView, sid: string) => void }) {
  const [sid, setSid] = useState(initialSid ?? "");
  const [goesBy, setGoesBy] = useState("");
  const [picture, setPicture] = useState(false);
  const [publicMap, setPublicMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<{ text: string; found?: string[] } | null>(null);

  const ready = !!sid && goesBy.trim().length >= SETTLE_LIMITS.goesByMin && !busy;

  async function join() {
    setBusy(true);
    setTrouble(null);
    const r = await settleApi.join(id, { ssid, sid }, { goesBy: goesBy.trim(), ...(picture ? { picture: true } : {}), ...(publicMap ? { publicMap: true } : {}) });
    setBusy(false);
    if (r.ok) return onJoined(r.data.view, sid);
    if (r.error === "private") return setTrouble({ text: SETTLE_COPY.privateFound, found: r.found });
    if (r.error === "taken") return setTrouble({ text: SETTLE_COPY.alreadyIn });
    if (r.error === "not-allowed") {
      forgetDesign(sid);
      return setTrouble({ text: "That design did not open as yours in this browser. Open it again with its private link." });
    }
    if (r.error === "full") return setTrouble({ text: `This settlement already holds ${SETTLE_LIMITS.domains} domains, as many as it can.` });
    if (r.error === "slow-down") return setTrouble({ text: "That is a lot of joining for one hour. Try again a little later." });
    if (r.error === "not-found") return setTrouble({ text: "This invitation is not good any more. Ask the keepers for the new one." });
    setTrouble({ text: r.error === "offline" ? "I could not reach the settlement. Check your connection." : "That did not go through. Check the name and try again." });
  }

  return (
    <Card as="section" aria-labelledby="st-join" className="mt-6">
      <h2 id="st-join" className="m-0 text-[1.3rem] font-medium">
        {title}
      </h2>
      <p className="mt-1">{SETTLE_COPY.joinLead}</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="wr-label m-0">{SETTLE_COPY.holds}</h3>
          <ul className="mb-0 mt-1 list-disc space-y-1 pl-5">
            {SETTLE_COPY.holdsList.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="wr-label m-0">{SETTLE_COPY.never}</h3>
          <ul className="mb-0 mt-1 list-disc space-y-1 pl-5">
            {SETTLE_COPY.neverList.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </div>
      <DesignPicker value={sid} onChange={setSid} prefer={prefer} />
      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void join();
        }}
      >
        <Field label={SETTLE_COPY.goesBy} hint={SETTLE_COPY.goesByHint} value={goesBy} maxLength={SETTLE_LIMITS.goesBy} autoComplete="off" onChange={(e) => setGoesBy(e.target.value)} required />
        <Check label={SETTLE_COPY.picture} hint={SETTLE_COPY.pictureHint} checked={picture} onChange={(e) => setPicture(e.target.checked)} />
        <Check label={SETTLE_COPY.publicMap} hint={SETTLE_COPY.publicMapHint} checked={publicMap} onChange={(e) => setPublicMap(e.target.checked)} />
        <ButtonRow className="mt-3">
          <Button type="submit" disabled={!ready}>
            {busy ? "Joining" : SETTLE_COPY.joinButton}
          </Button>
        </ButtonRow>
        {!sid ? <p className="wr-hint mt-1">Choose a design first.</p> : goesBy.trim().length < SETTLE_LIMITS.goesByMin ? <p className="wr-hint mt-1">Type the name you go by here.</p> : null}
      </form>
      {trouble ? (
        <Notice tone="care" title="Not yet" className="mt-3">
          <p className="m-0">{trouble.text}</p>
          {trouble.found?.length ? (
            <>
              <ul className="mb-0 mt-1 list-disc pl-5">
                {trouble.found.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <p className="m-0 mt-1">{SETTLE_COPY.privateFix}</p>
            </>
          ) : null}
        </Notice>
      ) : null}
    </Card>
  );
}
