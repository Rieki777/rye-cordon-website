/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The keepers' tools (lane SETTLE), for whoever holds the keepers' link: the
 * invitation to send and, looking its own part, the keepers' link to keep, a
 * new one of either, the name and words, the common places,
 * the listing in the shared library (off by default, said plainly), removing
 * a domain, and closing the settlement for good.
 */

import { useContext, useEffect, useState } from "react";
import { KeyRound, Mail } from "lucide-react";
import { useLocation } from "wouter";
import { Button, ButtonRow, Card, Check, Field, Notice, TextArea } from "@/components/wedding/kit";
import { LinkBox } from "@/components/wedding/journey/parts";
import { todayYmd } from "@/components/wedding/ring/helpers";
import { clean, cleanLong, SETTLE_LIMITS, stillToCome, type SettleStep, type SettleView } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { settleApi, type Asker, type Links } from "./api";
import { LiveCheck } from "./LiveCheck";
import { rememberJoined, rememberSettlement } from "./memory";
import { backTo, Question } from "./Question";
import { removedWords, takeOut, type Removed } from "./removing";
import { TakenOut } from "./TakenOut";
import { TroubleContext, TroubleLine, useClear } from "./trouble";

/**
 * A settlement link's address. `kind` is written before the key, so the two can be told apart in a chat: ?join for the
 * invitation, ?keepers for the keys. The page reads only the key after the #, so a link without the word still opens.
 */
export const settleLink = (key: string, kind?: "join" | "keepers") => `${typeof window === "undefined" ? "https://multiplayer.earth" : window.location.origin}/space/s${kind ? `?${kind}` : ""}#${key}`;

type Act = (step: SettleStep) => Promise<{ view: SettleView; links?: Links; ssid?: string } | null>;

export function KeeperTools({ view, who, busy, act, onClosed }: { view: SettleView; who: Asker; busy: boolean; act: Act; onClosed: () => void }) {
  const [links, setLinks] = useState<Links | null>(null);
  const [name, setName] = useState(view.name);
  const [words, setWords] = useState(view.words ?? "");
  const [saved, setSaved] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [renewToo, setRenewToo] = useState(false);
  // what came of the last removal: said outside the list, which goes when its last domain does
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [closing, setClosing] = useState("");
  const [closeTrouble, setCloseTrouble] = useState(false);
  const [renewed, setRenewed] = useState(false);
  // lane SEC3: a new keepers' link, asked first, the way a design's own link is replaced
  const [keeperAsk, setKeeperAsk] = useState(false);
  const [keeperRenewed, setKeeperRenewed] = useState(false);
  const [, navigate] = useLocation();
  const { clear } = useContext(TroubleContext);
  const clearNames = useClear("rename");
  const removeButton = (id: string) => `st-remove-${id}`;

  async function removeDomain(d: { id: string; goesBy: string }) {
    const own = d.id === view.who.domainId;
    const out = await takeOut(act, d, !own && renewToo, () => {
      setRemoving(null);
      // the button pressed is gone with the domain: the line that says what happened keeps the reader's place
      backTo("st-removed");
      if (own) rememberJoined(view.id, null);
    });
    if (!out) return;
    if (out.links) {
      setLinks(out.links);
      setRenewed(true);
    }
    setRemoved(out);
  }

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
  const today = todayYmd();
  const pubUrl = listed ? `/space/s/${listed.pid}` : "";

  return (
    <Card as="section" aria-labelledby="st-keep" className="mt-10">
      <h2 id="st-keep" className="m-0 text-[1.4rem] font-medium">
        {SETTLE_COPY.keepTitle}
      </h2>
      <p className="wr-hint mt-1">{SETTLE_COPY.keepLead}</p>

      {links ? (
        <>
          {/* the invitation first, as on the page after Begin: it is the one to send */}
          <Card className="wr-slip is-letter">
            <Mail aria-hidden="true" />
            <LinkBox title={SETTLE_COPY.inviteLink} note={SETTLE_COPY.inviteNote} url={settleLink(links.invite, "join")} shareText={SETTLE_COPY.inviteShare} />
          </Card>
          <ButtonRow className="!mt-1">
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
          </ButtonRow>
          {/* the hint is plain words; only the news of a new link is announced */}
          {renewed ? null : <p className="wr-hint mt-1">{SETTLE_COPY.newInviteHint}</p>}
          <p className="wr-hint mt-1" role="status">
            {renewed ? "A new invitation link is made. The old one no longer opens anything." : ""}
          </p>
          <TroubleLine at="invite.renew" />

          <Card className="wr-slip is-care">
            <KeyRound aria-hidden="true" />
            <p className="wr-hint m-0 pr-10">{SETTLE_COPY.forYouAlone}</p>
            <LinkBox title={SETTLE_COPY.keeperLink} note={SETTLE_COPY.keeperNote} url={settleLink(links.keeper, "keepers")} />
          </Card>
          <ButtonRow className="!mt-1">
            <Button id="st-new-keeper" variant="quiet" disabled={busy} aria-expanded={keeperAsk} onClick={() => (clear("keeper.renew"), setKeeperAsk((v) => !v))}>
              {SETTLE_COPY.newKeeper}
            </Button>
          </ButtonRow>
          {keeperAsk ? (
            <Notice tone="ask" title={SETTLE_COPY.newKeeper}>
              <p className="m-0">{SETTLE_COPY.newKeeperConfirm}</p>
              <ButtonRow className="mt-2">
                <Button disabled={busy} onClick={() => void renewKeeper()}>
                  {SETTLE_COPY.newKeeperYes}
                </Button>
                <Button variant="quiet" onClick={() => (setKeeperAsk(false), backTo("st-new-keeper"))}>
                  {SETTLE_COPY.newKeeperKeep}
                </Button>
              </ButtonRow>
            </Notice>
          ) : null}
          <p className="wr-hint mt-1" role="status" data-keeper-renewed={keeperRenewed ? "" : undefined}>
            {keeperRenewed ? SETTLE_COPY.newKeeperDone : ""}
          </p>
          <TroubleLine at="keeper.renew" />
        </>
      ) : null}

      <form
        className="mt-6"
        onChange={clearNames}
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act({ step: "rename", name: name.trim(), words: words.trim() });
          setSaved(!!r);
        }}
      >
        <h3 className="m-0 text-[1.15rem] font-medium">The name and the words</h3>
        <Field label={SETTLE_COPY.name} value={name} maxLength={SETTLE_LIMITS.name} onChange={(e) => (setName(e.target.value), setSaved(false))} required />
        <TextArea label={SETTLE_COPY.words} hint={SETTLE_COPY.wordsHint} rows={3} value={words} maxLength={SETTLE_LIMITS.words} onChange={(e) => (setWords(e.target.value), setSaved(false))} />
        <TakenOut
          words={[
            { what: "The name", typed: name, cleaned: clean(name, SETTLE_LIMITS.name) },
            { what: "The few words", typed: words, cleaned: cleanLong(words, SETTLE_LIMITS.words) },
          ]}
        />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || name.trim().length < SETTLE_LIMITS.nameMin}>
            {SETTLE_COPY.rename}
          </Button>
        </ButtonRow>
        <p className="wr-hint mt-1" role="status">
          {saved ? "Saved." : ""}
        </p>
        <TroubleLine at="rename" />
      </form>

      <fieldset className="m-0 mt-6 border-0 p-0">
        <legend className="m-0 text-[1.15rem] font-medium">{SETTLE_COPY.commonTitle}</legend>
        <p className="wr-hint mt-1">{SETTLE_COPY.commonHint}</p>
        <LiveCheck label="A common house" checked={common.house} disabled={busy} onSet={(on) => act({ step: "common.set", house: on })} />
        <LiveCheck label="A school" checked={common.school} disabled={busy} onSet={(on) => act({ step: "common.set", school: on })} />
        <LiveCheck label="A common grove" checked={common.grove} disabled={busy} onSet={(on) => act({ step: "common.set", grove: on })} />
        <TroubleLine at="common.set" />
      </fieldset>

      <div className="mt-6">
        <h3 className="m-0 text-[1.15rem] font-medium">{SETTLE_COPY.listTitle}</h3>
        {view.takenDown ? (
          <Notice tone="care" title={false} className="mt-2">
            <p className="m-0">{SETTLE_COPY.takenDown}</p>
          </Notice>
        ) : null}
        <LiveCheck label={SETTLE_COPY.listOn} hint={SETTLE_COPY.listHint} checked={!!listed} disabled={busy} onSet={(on) => act({ step: "listed.set", on })} />
        <TroubleLine at="listed.set" />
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
                    <Question>
                      {[SETTLE_COPY.removeConfirm, stillToCome(view.gatherings ?? [], d.id, today) ? SETTLE_COPY.removeGatherings(stillToCome(view.gatherings ?? [], d.id, today)) : "", d.id === view.who.domainId ? "" : SETTLE_COPY.removeRejoin].filter(Boolean).join(" ")}
                    </Question>
                    {/* off unless ticked: it also stops the invitations other people hold */}
                    {d.id === view.who.domainId ? null : <Check label={SETTLE_COPY.removeRenew} hint={SETTLE_COPY.removeRenewHint} checked={renewToo} onChange={(e) => setRenewToo(e.target.checked)} />}
                    <ButtonRow className="mt-1">
                      <Button variant="outline" sentence disabled={busy} onClick={() => void removeDomain(d)}>
                        {`Yes, remove ${d.goesBy}`}
                      </Button>
                      <Button variant="quiet" onClick={() => (clear(`remove:${d.id}`), setRemoving(null), backTo(removeButton(d.id)))}>
                        {SETTLE_COPY.keepIt}
                      </Button>
                    </ButtonRow>
                    <TroubleLine at={`remove:${d.id}`} />
                  </div>
                ) : (
                  <ButtonRow className="!mt-0">
                    <Button id={removeButton(d.id)} variant="quiet" sentence onClick={() => (clear(`remove:${d.id}`), setRemoving(d.id), setRenewToo(false), setRemoved(null))} aria-label={`${SETTLE_COPY.removeDomain}: ${d.goesBy}`}>
                      {`${SETTLE_COPY.removeDomain}: ${d.goesBy}`}
                    </Button>
                  </ButtonRow>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p id="st-removed" tabIndex={-1} className="m-0 mt-2 outline-none" role="status">
        {removed ? removedWords(removed) : ""}
      </p>
      {removed?.links ? <LinkBox title={SETTLE_COPY.newInviteLink} url={settleLink(removed.links.invite, "join")} shareText={SETTLE_COPY.inviteShare} /> : null}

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
        <Field label={SETTLE_COPY.closeConfirm} value={closing} autoComplete="off" onChange={(e) => (setClosing(e.target.value), setCloseTrouble(false))} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={closing.trim().toLowerCase() !== "close"}>
            {SETTLE_COPY.closeYes}
          </Button>
        </ButtonRow>
        {closeTrouble ? <p role="alert" className="wr-error mt-2">That did not go through. Try again in a moment.</p> : null}
      </form>
    </Card>
  );
}
