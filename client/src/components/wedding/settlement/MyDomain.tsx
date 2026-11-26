/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A joined domain's own card (lane SETTLE): when its copy was last sent,
 * "Send my latest design" (with the picture only when ticked), whether its
 * land is drawn on the public map if the settlement is listed, and leaving,
 * which takes its copy out at once.
 */

import { useState } from "react";
import { Button, ButtonRow, Card, Check, Notice } from "@/components/wedding/kit";
import type { DomainLine, SettleStep, SettleView } from "@shared/wedding/settlement";
import { sentWords, SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { settleApi, type Asker } from "./api";
import { LiveCheck } from "./LiveCheck";

export function MyDomain({ view, me, who, busy, act, onView, onLeft }: { view: SettleView; me: DomainLine; who: Asker; busy: boolean; act: (s: SettleStep) => Promise<unknown>; onView: (v: SettleView) => void; onLeft: () => void }) {
  const [picture, setPicture] = useState(me.picture);
  const [state, setState] = useState<"" | "sending" | "sent" | "trouble">("");
  const [found, setFound] = useState<string[]>([]);
  const [leaving, setLeaving] = useState(false);

  async function send() {
    setState("sending");
    setFound([]);
    const r = await settleApi.send(view.id, who, { picture });
    if (r.ok) {
      onView(r.data.view);
      setState("sent");
    } else {
      setFound(r.found ?? []);
      setState("trouble");
    }
  }

  return (
    <Card as="section" aria-labelledby="st-mine" tone="selected" className="mt-6">
      <h2 id="st-mine" className="m-0 text-[1.3rem] font-medium">
        {SETTLE_COPY.mineTitle}: {me.goesBy}
      </h2>
      <p className="m-0 mt-1">
        {SETTLE_COPY.lastSent} {sentWords(me.sentAt)}.
      </p>
      <p className="wr-hint mt-1">{SETTLE_COPY.sendHint}</p>
      <Check label={SETTLE_COPY.picture} hint={SETTLE_COPY.pictureHint} checked={picture} onChange={(e) => setPicture(e.target.checked)} />
      <ButtonRow className="mt-2">
        <Button disabled={busy || state === "sending"} onClick={() => void send()}>
          {state === "sending" ? "Sending" : SETTLE_COPY.sendLatest}
        </Button>
      </ButtonRow>
      <p className="wr-hint mt-1" role="status" aria-live="polite">
        {state === "sent" ? SETTLE_COPY.sent : ""}
      </p>
      {state === "trouble" ? (
        <Notice tone="care" title="Not sent" className="mt-2">
          {found.length ? (
            <>
              <p className="m-0">{SETTLE_COPY.privateFound}</p>
              <ul className="mb-0 mt-1 list-disc pl-5">
                {found.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <p className="m-0 mt-1">{SETTLE_COPY.privateFix}</p>
            </>
          ) : (
            <p className="m-0">That did not go through. Try again in a moment.</p>
          )}
        </Notice>
      ) : null}
      <LiveCheck className="mt-3" label={SETTLE_COPY.publicMap} hint={SETTLE_COPY.publicMapHint} checked={me.onPublicMap} disabled={busy} onSet={(on) => act({ step: "publicMap.set", on })} />
      <div className="mt-4">
        {leaving ? (
          <>
            <p className="m-0">{SETTLE_COPY.leaveConfirm}</p>
            <ButtonRow className="mt-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  const ok = await act({ step: "leave" });
                  if (ok) onLeft();
                }}
              >
                {SETTLE_COPY.leaveYes}
              </Button>
              <Button variant="quiet" onClick={() => setLeaving(false)}>
                Stay
              </Button>
            </ButtonRow>
          </>
        ) : (
          <ButtonRow>
            <Button variant="quiet" onClick={() => setLeaving(true)}>
              {SETTLE_COPY.leave}
            </Button>
          </ButtonRow>
        )}
      </div>
    </Card>
  );
}
