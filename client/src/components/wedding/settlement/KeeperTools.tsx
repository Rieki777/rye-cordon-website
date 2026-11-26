/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The keepers' tools (lane SETTLE), for whoever holds the keepers' link: the
 * two links, a new invitation link, the name and words, the common places,
 * the listing in the shared library (off by default, said plainly), removing
 * a domain, and closing the settlement for good.
 */

import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Button, ButtonRow, Card, Field, Notice, TextArea } from "@/components/wedding/kit";
import { LinkBox } from "@/components/wedding/journey/parts";
import { SETTLE_LIMITS, type SettleStep, type SettleView } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { settleApi, type Asker, type Links } from "./api";
import { LiveCheck } from "./LiveCheck";
import { rememberSettlement } from "./memory";

export const settleLink = (key: string) => `${typeof window === "undefined" ? "https://multiplayer.earth" : window.location.origin}/space/s#${key}`;

type Act = (step: SettleStep) => Promise<{ view: SettleView; links?: Links; ssid?: string } | null>;

export function KeeperTools({ view, who, busy, act, onClosed }: { view: SettleView; who: Asker; busy: boolean; act: Act; onClosed: () => void }) {
  const [links, setLinks] = useState<Links | null>(null);
  const [name, setName] = useState(view.name);
  const [words, setWords] = useState(view.words ?? "");
  const [saved, setSaved] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [closing, setClosing] = useState("");
  const [closeTrouble, setCloseTrouble] = useState(false);
  const [renewed, setRenewed] = useState(false);
  // lane SEC3: a new keepers' link, asked first, the way a design's own link is replaced
  const [keeperAsk, setKeeperAsk] = useState(false);
  const [keeperRenewed, setKeeperRenewed] = useState(false);
  const [, navigate] = useLocation();

  async function renewKeeper() {
    const r = await act({ step: "keeper.renew" });
    setKeeperAsk(false);
    if (!r?.links) return;
    setLinks(r.links);
    setKeeperRenewed(true);
    if (r.ssid) {
      // this phone moves to the new link: remembered here, and in the address, so the next look asks with it
      rememberSettlement({ ssid: r.ssid, id: view.id, name: view.name, kind: "keeper" });
      const p = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
      p.set("id", view.id);
      p.set("s", r.ssid);
      navigate(`/space/s?${p.toString()}`, { replace: true });
    }
  }

  useEffect(() => {
    let alive = true;
    void settleApi.links(view.id, who).then((r) => {
      if (alive && r.ok) setLinks(r.data);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.id, who.ssid]);

  const common = view.common ?? { house: true, school: true, grove: true };
  const listed = view.listed;
  const pubUrl = listed ? `/space/s/${listed.pid}` : "";

  return (
    <Card as="section" aria-labelledby="st-keep" className="mt-10">
      <h2 id="st-keep" className="m-0 text-[1.4rem] font-medium">
        {SETTLE_COPY.keepTitle}
      </h2>
      <p className="wr-hint mt-1">{SETTLE_COPY.keepLead}</p>

      {links ? (
        <>
          <LinkBox
            title={SETTLE_COPY.keeperLink}
            note={SETTLE_COPY.keeperNote}
            url={settleLink(links.keeper)}
            extra={
              <Button variant="quiet" disabled={busy} aria-expanded={keeperAsk} onClick={() => setKeeperAsk((v) => !v)}>
                {SETTLE_COPY.newKeeper}
              </Button>
            }
          />
          {keeperAsk ? (
            <Notice tone="ask" title={SETTLE_COPY.newKeeper}>
              <p className="m-0">{SETTLE_COPY.newKeeperConfirm}</p>
              <ButtonRow className="mt-2">
                <Button disabled={busy} onClick={() => void renewKeeper()}>
                  {SETTLE_COPY.newKeeperYes}
                </Button>
                <Button variant="quiet" onClick={() => setKeeperAsk(false)}>
                  {SETTLE_COPY.newKeeperKeep}
                </Button>
              </ButtonRow>
            </Notice>
          ) : null}
          <p className="wr-hint mt-1" role="status" data-keeper-renewed={keeperRenewed ? "" : undefined}>
            {keeperRenewed ? SETTLE_COPY.newKeeperDone : ""}
          </p>
          <LinkBox
            title={SETTLE_COPY.inviteLink}
            note={SETTLE_COPY.inviteNote}
            url={settleLink(links.invite)}
            shareText={SETTLE_COPY.inviteShare}
            extra={
              <Button
                variant="quiet"
                disabled={busy}
                onClick={async () => {
                  const r = await act({ step: "invite.renew" });
                  if (r?.links) {
                    setLinks(r.links);
                    setRenewed(true);
                  }
                }}
              >
                {SETTLE_COPY.newInvite}
              </Button>
            }
          />
          {/* the hint is plain words; only the news of a new link is announced */}
          {renewed ? null : <p className="wr-hint mt-1">{SETTLE_COPY.newInviteHint}</p>}
          <p className="wr-hint mt-1" role="status">
            {renewed ? "A new invitation link is made. The old one no longer opens anything." : ""}
          </p>
        </>
      ) : null}

      <form
        className="mt-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act({ step: "rename", name: name.trim(), words: words.trim() });
          setSaved(!!r);
        }}
      >
        <h3 className="m-0 text-[1.15rem] font-medium">The name and the words</h3>
        <Field label={SETTLE_COPY.name} value={name} maxLength={SETTLE_LIMITS.name} onChange={(e) => (setName(e.target.value), setSaved(false))} required />
        <TextArea label={SETTLE_COPY.words} rows={2} value={words} maxLength={SETTLE_LIMITS.words} onChange={(e) => (setWords(e.target.value), setSaved(false))} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || name.trim().length < SETTLE_LIMITS.nameMin}>
            {SETTLE_COPY.rename}
          </Button>
        </ButtonRow>
        <p className="wr-hint mt-1" role="status">
          {saved ? "Saved." : ""}
        </p>
      </form>

      <fieldset className="m-0 mt-6 border-0 p-0">
        <legend className="m-0 text-[1.15rem] font-medium">{SETTLE_COPY.commonTitle}</legend>
        <p className="wr-hint mt-1">{SETTLE_COPY.commonHint}</p>
        <LiveCheck label="A common house" checked={common.house} disabled={busy} onSet={(on) => act({ step: "common.set", house: on })} />
        <LiveCheck label="A school" checked={common.school} disabled={busy} onSet={(on) => act({ step: "common.set", school: on })} />
        <LiveCheck label="A common grove" checked={common.grove} disabled={busy} onSet={(on) => act({ step: "common.set", grove: on })} />
      </fieldset>

      <div className="mt-6">
        <h3 className="m-0 text-[1.15rem] font-medium">{SETTLE_COPY.listTitle}</h3>
        {view.takenDown ? (
          <Notice tone="care" title={false} className="mt-2">
            <p className="m-0">{SETTLE_COPY.takenDown}</p>
          </Notice>
        ) : null}
        <LiveCheck label={SETTLE_COPY.listOn} hint={SETTLE_COPY.listHint} checked={!!listed} disabled={busy} onSet={(on) => act({ step: "listed.set", on })} />
        <p className="m-0 mt-1" role="status">
          {listed ? SETTLE_COPY.listedNow : ""}
        </p>
        {listed ? (
          <div>
            <ButtonRow className="!mt-1">
              <Button variant="quiet" href={pubUrl}>
                {SETTLE_COPY.listedLink}
              </Button>
            </ButtonRow>
          </div>
        ) : null}
      </div>

      {(view.domains ?? []).length ? (
        <div className="mt-6">
          <h3 className="m-0 text-[1.15rem] font-medium">Remove a domain</h3>
          <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
            {(view.domains ?? []).map((d) => (
              <li key={d.id}>
                {removing === d.id ? (
                  <div>
                    <p className="m-0">{SETTLE_COPY.removeConfirm}</p>
                    <ButtonRow className="mt-1">
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          await act({ step: "domain.remove", id: d.id });
                          setRemoving(null);
                        }}
                      >
                        {`Yes, remove ${d.goesBy}`}
                      </Button>
                      <Button variant="quiet" onClick={() => setRemoving(null)}>
                        Keep it
                      </Button>
                    </ButtonRow>
                  </div>
                ) : (
                  <ButtonRow className="!mt-0">
                    <Button variant="quiet" sentence onClick={() => setRemoving(d.id)} aria-label={`${SETTLE_COPY.removeDomain}: ${d.goesBy}`}>
                      {`${SETTLE_COPY.removeDomain}: ${d.goesBy}`}
                    </Button>
                  </ButtonRow>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <form
        className="mt-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (closing.trim().toLowerCase() !== "close") return;
          const r = await settleApi.close(view.id, who);
          if (r.ok) onClosed();
          else setCloseTrouble(true);
        }}
      >
        <h3 className="m-0 text-[1.15rem] font-medium">{SETTLE_COPY.close}</h3>
        <p className="wr-hint mt-1">{SETTLE_COPY.closeHint}</p>
        <Field label={SETTLE_COPY.closeConfirm} value={closing} autoComplete="off" onChange={(e) => setClosing(e.target.value)} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={closing.trim().toLowerCase() !== "close"}>
            {SETTLE_COPY.closeYes}
          </Button>
        </ButtonRow>
        {closeTrouble ? <p className="wr-error mt-2">That did not go through. Try again in a moment.</p> : null}
      </form>
    </Card>
  );
}
