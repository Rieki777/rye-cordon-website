/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A joined domain's own card (lane SETTLE): when its copy was last sent,
 * "Send my latest design" (with the picture only when ticked), the name its
 * people go by here, whether its land is drawn on the public map if the
 * settlement is listed (and that it is listed, once it is), and leaving, which
 * takes its copy out at once.
 */

import { useId, useRef, useState } from "react";
import { Button, ButtonRow, Card, Check, Field, Notice } from "@/components/wedding/kit";
import { todayYmd } from "@/components/wedding/ring/helpers";
import { clean, SETTLE_LIMITS, stillToCome, type DomainLine, type SettleStep, type SettleView } from "@shared/wedding/settlement";
import { sentWords, SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { settleApi, type Asker } from "./api";
import { LiveCheck } from "./LiveCheck";
import { backTo, Question } from "./Question";
import { TakenOut } from "./TakenOut";
import { TroubleLine, useClear } from "./trouble";

/** The name a domain goes by here, changed in one go: never as it is typed, or the neighbors would read half a name. */
function ChangeName({ me, busy, act }: { me: DomainLine; busy: boolean; act: (s: SettleStep) => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(me.goesBy);
  const [saved, setSaved] = useState(false);
  const typed = name.trim();
  const opener = useRef<HTMLButtonElement>(null);
  const clear = useClear("goesBy.set");
  const shut = () => {
    clear();
    setOpen(false);
    window.setTimeout(() => opener.current?.focus(), 0);
  };
  return (
    <div className="mt-1">
      {open ? (
        <form
          className="mt-2"
          onChange={clear}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || typed.length < SETTLE_LIMITS.goesByMin) return;
            if (typed !== me.goesBy && !(await act({ step: "goesBy.set", goesBy: typed }))) return;
            setSaved(typed !== me.goesBy);
            shut();
          }}
        >
          <Field
            autoFocus
            label={SETTLE_COPY.goesBy}
            hint={`${SETTLE_COPY.goesByHint} ${SETTLE_COPY.goesByCount(name.length, SETTLE_LIMITS.goesBy)}`}
            value={name}
            maxLength={SETTLE_LIMITS.goesBy}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            required
          />
          <TakenOut words={[{ what: "The name", typed: name, cleaned: clean(name, SETTLE_LIMITS.goesBy) }]} />
          <ButtonRow className="mt-3">
            <Button type="submit" variant="outline" disabled={busy || typed.length < SETTLE_LIMITS.goesByMin}>
              {SETTLE_COPY.saveName}
            </Button>
            <Button variant="quiet" onClick={shut}>
              Cancel
            </Button>
          </ButtonRow>
          <TroubleLine at="goesBy.set" />
        </form>
      ) : (
        <ButtonRow className="!mt-0">
          <Button
            ref={opener}
            variant="quiet"
            className="-ml-3"
            onClick={() => {
              setName(me.goesBy);
              setSaved(false);
              setOpen(true);
            }}
          >
            {SETTLE_COPY.changeName}
          </Button>
        </ButtonRow>
      )}
      <p className="wr-hint m-0" role="status">
        {saved ? SETTLE_COPY.nameSaved : ""}
      </p>
    </div>
  );
}

export function MyDomain({ view, me, who, busy, act, onView, onLeft, onStale }: { view: SettleView; me: DomainLine; who: Asker; busy: boolean; act: (s: SettleStep) => Promise<unknown>; onView: (v: SettleView) => void; onLeft: () => void; /** a keeper took this land out while the page was open */ onStale: () => void }) {
  const [picture, setPicture] = useState(me.picture);
  const [state, setState] = useState<"" | "sending" | "sent" | "trouble">("");
  const [found, setFound] = useState<string[]>([]);
  const [leaving, setLeaving] = useState(false);
  const leaveButton = useId();
  const clearLeave = useClear("leave");
  const going = stillToCome(view.gatherings ?? [], me.id, todayYmd());

  async function send() {
    setState("sending");
    setFound([]);
    const r = await settleApi.send(view.id, who, { picture });
    if (r.ok) {
      onView(r.data.view);
      setState("sent");
    } else {
      if (r.error === "not-found" || r.error === "not-allowed") onStale();
      setFound(r.found ?? []);
      setState("trouble");
    }
  }

  return (
    <Card as="section" aria-labelledby="st-mine" tone="selected" className="mt-6">
      <h2 id="st-mine" className="m-0 text-[1.3rem] font-medium">
        {SETTLE_COPY.mineTitle}: {me.goesBy}
      </h2>
      <ChangeName me={me} busy={busy} act={act} />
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
      {view.listed ? (
        <div className="mt-4">
          <p className="m-0">{me.onPublicMap ? SETTLE_COPY.listedDrawn : SETTLE_COPY.listedNotDrawn}</p>
          <ButtonRow className="!mt-0">
            <Button variant="quiet" className="-ml-3" href={`/space/s/${view.listed.pid}`}>
              {SETTLE_COPY.listedLink}
            </Button>
          </ButtonRow>
        </div>
      ) : null}
      <LiveCheck className="mt-3" label={SETTLE_COPY.publicMap} hint={SETTLE_COPY.publicMapHint} checked={me.onPublicMap} disabled={busy} onSet={(on) => act({ step: "publicMap.set", on })} />
      <TroubleLine at="publicMap.set" />
      <div className="mt-4">
        {leaving ? (
          <>
            <Question>
              {SETTLE_COPY.leaveConfirm}
              {going ? ` ${SETTLE_COPY.leaveGatherings(going)}` : ""}
            </Question>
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
              <Button
                variant="quiet"
                onClick={() => {
                  clearLeave();
                  setLeaving(false);
                  backTo(leaveButton);
                }}
              >
                Stay
              </Button>
            </ButtonRow>
            <TroubleLine at="leave" />
          </>
        ) : (
          <ButtonRow>
            <Button id={leaveButton} variant="quiet" onClick={() => setLeaving(true)}>
              {SETTLE_COPY.leave}
            </Button>
          </ButtonRow>
        )}
      </div>
    </Card>
  );
}
