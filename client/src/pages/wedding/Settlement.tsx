/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/s: one settlement, private (lane SETTLE). It opens from a link
 * (/space/s#<key>: the keepers' or the invitation), and the key leaves the
 * address at once; after that the address names the settlement, the
 * settlement session this phone holds (s) and the design acting for it (w),
 * none of which opens anything without this browser's own cookie.
 *
 * Someone invited sees the name, the few words and how many have joined, and
 * can join with a design. A keeper or a joined domain sees the map, the
 * domains, the gatherings, their own tools, the books' telling, and first what
 * has come since this browser last looked. A neighbor whose copy was taken out
 * is told so, and is not greeted as somebody new.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Button, ButtonRow, CanonPanel, Card, Eyebrow, Notice, Sheet, useTitle } from "@/components/wedding/kit";
import { settleApi, type Asker, type Links, type SettleTrouble } from "@/components/wedding/settlement/api";
import { DomainCopy } from "@/components/wedding/settlement/DomainCopy";
import { Gatherings } from "@/components/wedding/settlement/Gatherings";
import { JoinPanel } from "@/components/wedding/settlement/JoinPanel";
import { KeeperTools } from "@/components/wedding/settlement/KeeperTools";
import { begunFrom, designsHere, forgetSettlement, forgetUnopened, joinedWith, rememberJoined, rememberSeen, rememberSettlement, seenUpTo } from "@/components/wedding/settlement/memory";
import { MyDomain } from "@/components/wedding/settlement/MyDomain";
import { SettlementMap, type MapDomain } from "@/components/wedding/settlement/SettlementMap";
import { clearedAt, PAGE, spotOf, TroubleContext, type SettleSpotTrouble } from "@/components/wedding/settlement/trouble";
import { SinceLastTime } from "@/components/wedding/settlement/SinceLastTime";
import { SETTLEMENT_PANEL } from "@shared/wedding/canon";
import { areaWords } from "@shared/wedding/geometry";
import { isMember, newestIn, SETTLE_ID, type SettleStep, type SettleView } from "@shared/wedding/settlement";
import { sentWords, SETTLE_COPY } from "@shared/wedding/settlementCopy";
import "@/styles/wedding.css";

type Got = { state: "loading" } | { state: "gone" } | { state: "offline" } | { state: "closed" } | { state: "left" } | { state: "removed"; view?: SettleView; w: string } | { state: "ok"; view: SettleView };

const KEY = /^[A-Za-z0-9_-]{24}$/;
const SID = /^[A-Za-z0-9_-]{10}$/;

const TROUBLE: Partial<Record<SettleTrouble, string>> = {
  "slow-down": "That is a lot of changes for one hour. Try again a little later.",
  offline: "I could not reach the settlement. Check your connection and try again.",
  "not-allowed": "That is for someone else to do here.",
  full: "This settlement holds as many as it can.",
  bad: "That did not go through. Check what you typed and try again.",
  server: "Something went wrong on my side. Try again in a moment.",
  "not-found": "What you pressed is not here any more. Somebody else may have changed it, so I have looked again.",
};

function addressFor(id: string, ssid?: string | null, sid?: string | null) {
  const p = new URLSearchParams({ id });
  if (ssid) p.set("s", ssid);
  if (sid) p.set("w", sid);
  return `/space/s?${p.toString()}`;
}

/**
 * Which design on this phone is already one of this settlement's domains? First the one this phone joined it with;
 * then the server is asked, through each design's own session, which settlements that design is in.
 */
async function memberHere(id: string): Promise<string | null> {
  const known = joinedWith(id);
  if (known) return known;
  for (const d of designsHere().slice(0, 8)) {
    const r = await settleApi.mine(d.sid);
    if (r.ok && r.data.settlements.some((s) => s.id === id)) return d.sid;
  }
  return null;
}

/** The design this browser joined with, when that design's own session says it is no domain of this settlement any more. No answer is no news: null. */
async function noLonger(id: string): Promise<string | null> {
  const w = joinedWith(id);
  if (!w) return null;
  const m = await settleApi.mine(w);
  return m.ok && !m.data.settlements.some((s) => s.id === id) ? w : null;
}

const shell = (children: ReactNode) => (
  <div className="wr min-h-screen pt-24 md:pt-28">
    <div className="mx-auto w-full max-w-[52rem] px-4 pb-16">{children}</div>
  </div>
);

export default function SettlementPage() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const id = params.get("id") ?? "";
  const ssid = params.get("s");
  const sid = params.get("w");
  const who: Asker = useMemo(() => ({ ssid: ssid && SID.test(ssid) ? ssid : null, sid: sid && SID.test(sid) ? sid : null }), [ssid, sid]);
  const [got, setGot] = useState<Got>({ state: "loading" });
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<SettleSpotTrouble | null>(null);
  const clearTrouble = useCallback((at: string) => setTrouble((t) => clearedAt(t, at)), []);
  const spots = useMemo(() => ({ trouble, clear: clearTrouble }), [trouble, clearTrouble]);
  const pageTrouble = useRef<HTMLParagraphElement>(null);
  // the page's own heading: it takes the focus when the page turns into another one under the reader
  const top = useRef<HTMLHeadingElement>(null);
  // how far this browser had read before this visit: kept while the page is open, so its news does not vanish on a reload of the view
  const [since, setSince] = useState<{ id: string; at: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // said once a design has joined, in the joined view's own live line
  const [joinedNow, setJoinedNow] = useState(false);

  // left, closed or taken out: the tab says so too
  const endTitle = got.state === "left" ? SETTLE_COPY.leftTitle : got.state === "closed" ? SETTLE_COPY.closedTitle : got.state === "removed" ? SETTLE_COPY.removedTitle : "";
  useTitle(got.state === "ok" ? `${got.view.name} · A settlement · Space of Love` : endTitle ? `${endTitle} · Space of Love` : "A settlement · Space of Love");

  // a second link pasted over the first in the same tab changes only what follows the #, and the page is not loaded again
  const [pasted, setPasted] = useState(0);
  useEffect(() => {
    const on = () => setPasted((n) => n + 1);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  // a link in the address: open it once, remember it on this phone, and take the key out of the address
  useEffect(() => {
    const key = window.location.hash.replace(/^#/, "").trim();
    if (!KEY.test(key)) return;
    let alive = true;
    void settleApi.open(key).then(async (r) => {
      if (!alive) return;
      if (!r.ok) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        setGot({ state: r.error === "offline" ? "offline" : "gone" });
        return;
      }
      rememberSettlement({ ssid: r.data.ssid, id: r.data.id, name: r.data.view.name, kind: r.data.view.who.keeper ? "keeper" : "invite" });
      // a neighbor who joined comes back to their joined view: the design this phone joined with, or one the server
      // can tell is a member from its own session, acts for the page; then the page loads as that domain
      const w = who.sid ?? (await memberHere(r.data.id));
      if (!alive) return;
      if (!w) setGot({ state: "ok", view: r.data.view });
      navigate(addressFor(r.data.id, r.data.ssid, w), { replace: true });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasted]);

  const load = useCallback(async () => {
    if (KEY.test(window.location.hash.replace(/^#/, ""))) return;
    if (!SETTLE_ID.test(id) || (!who.ssid && !who.sid)) {
      setGot({ state: "gone" });
      return;
    }
    const r = await settleApi.get(id, who);
    if (r.ok) {
      const v = r.data;
      // no design named in the address (an older /space link, a keeper's own link): find the one that joined here
      if (!who.sid && !v.who.domainId) {
        const w = await memberHere(id);
        if (w) {
          navigate(addressFor(id, who.ssid, w), { replace: true });
          return;
        }
      }
      // somebody whose copy was taken out is told so, and is not invited like a stranger
      const w = isMember(v.who) ? null : await noLonger(id);
      if (w) {
        setGot({ state: "removed", view: v, w });
        return;
      }
      if (v.who.domainId && who.sid) {
        rememberSettlement({ ssid: who.ssid ?? "", id: v.id, name: v.name, kind: v.who.keeper ? "keeper" : who.ssid ? "invite" : "member", w: who.sid });
      }
      setGot({ state: "ok", view: v });
    } else {
      const w = r.error === "not-found" ? await noLonger(id) : null;
      if (w) {
        setGot({ state: "removed", w });
        return;
      }
      if (r.error === "not-found") forgetUnopened(id, who.ssid);
      setGot({ state: r.error === "offline" ? "offline" : "gone" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, who]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = useCallback(
    async (step: SettleStep): Promise<{ view: SettleView; links?: Links } | null> => {
      if (got.state !== "ok") return null;
      setBusy(true);
      setTrouble(null);
      const r = await settleApi.act(got.view.id, who, step);
      setBusy(false);
      if (r.ok) {
        setGot({ state: "ok", view: r.data.view });
        return r.data;
      }
      // said beside the button that was pressed; only what is gone from the page is said at its top
      const text = r.error === "private" && r.found?.length ? SETTLE_COPY.privateWords(r.found) : (TROUBLE[r.error] ?? TROUBLE.bad!);
      setTrouble({ at: r.error === "not-found" ? PAGE : spotOf(step), text });
      // what is not here, or not this reader's any more: look again (a neighbor may just have been taken out)
      if (r.error === "not-found" || r.error === "not-allowed") void load();
      return null;
    },
    [got, who, load],
  );
  const actOk = useCallback(async (s: SettleStep) => !!(await act(s)), [act]);
  useEffect(() => {
    if (trouble?.at === PAGE) pageTrouble.current?.scrollIntoView({ block: "center" });
  }, [trouble]);
  // what a member's page holds now is read: the next visit starts from here
  const shown = got.state === "ok" && isMember(got.view.who) ? got.view : null;
  useEffect(() => {
    if (!shown) return;
    // a first visit starts from the page as it is: nothing in it is news, and whatever comes after it is
    if (since?.id !== shown.id) setSince({ id: shown.id, at: seenUpTo(shown.id) ?? newestIn(shown) });
    else rememberSeen(shown.id, newestIn(shown));
  }, [shown, since]);
  // leaving, closing or being taken out ends the page: its few words are read from the top, and a screen reader hears them
  useEffect(() => {
    if (!endTitle) return;
    window.scrollTo({ top: 0 });
    top.current?.focus({ preventScroll: true });
  }, [endTitle]);

  if (got.state === "loading") {
    return shell(
      <div role="status">
        <Eyebrow>{SETTLE_COPY.eyebrow}</Eyebrow>
        <h1 className="wr-title">One moment</h1>
        <p className="wr-lead">I am opening the settlement.</p>
      </div>,
    );
  }
  if (got.state === "removed") {
    const { view, w } = got;
    return shell(
      <>
        <Eyebrow>{view?.name ?? SETTLE_COPY.eyebrow}</Eyebrow>
        <h1 ref={top} tabIndex={-1} className="wr-title" style={{ outline: "none" }}>
          {SETTLE_COPY.removedTitle}
        </h1>
        <p className="wr-lead">{view ? SETTLE_COPY.removedLead : SETTLE_COPY.removedOrClosed}</p>
        <ButtonRow className="mt-6">
          <Button href={`/w/${w}`} onClick={() => forgetSettlement(id)}>
            {SETTLE_COPY.openMine}
          </Button>
          <Button variant="outline" href="/space" onClick={() => forgetSettlement(id)}>
            Back to Space of Love
          </Button>
        </ButtonRow>
        {view ? (
          <ButtonRow>
            <Button
              variant="quiet"
              onClick={() => {
                rememberJoined(view.id, null);
                setGot({ state: "ok", view });
                window.scrollTo({ top: 0 });
                window.setTimeout(() => top.current?.focus({ preventScroll: true }), 0);
              }}
            >
              {SETTLE_COPY.joinAgain}
            </Button>
          </ButtonRow>
        ) : null}
      </>,
    );
  }
  if (got.state !== "ok") {
    const title = got.state === "offline" ? SETTLE_COPY.offlineTitle : endTitle || SETTLE_COPY.notOpenTitle;
    const lead = got.state === "offline" ? SETTLE_COPY.offlineLead : got.state === "closed" ? SETTLE_COPY.closed : got.state === "left" ? SETTLE_COPY.left : SETTLE_COPY.notOpenLead;
    return shell(
      <>
        <Eyebrow>{SETTLE_COPY.eyebrow}</Eyebrow>
        <h1 ref={top} tabIndex={-1} className="wr-title" style={{ outline: "none" }}>
          {title}
        </h1>
        <p className="wr-lead">{lead}</p>
        <ButtonRow className="mt-6">
          <Button href="/space">Back to Space of Love</Button>
        </ButtonRow>
      </>,
    );
  }

  const view = got.view;
  const member = isMember(view.who);
  const domains = view.domains ?? [];
  const me = domains.find((d) => d.id === view.who.domainId);
  const mapDomains: MapDomain[] = domains.filter((d) => view.thumbs?.[d.id]).map((d) => ({ id: d.id, name: d.goesBy, thumb: view.thumbs![d.id], areaM2: d.areaM2, mine: d.id === view.who.domainId }));
  const opened = domains.find((d) => d.id === open) ?? null;
  const joined = (v: SettleView, designSid: string) => {
    rememberSettlement({ ssid: who.ssid ?? "", id: v.id, name: v.name, kind: v.who.keeper ? "keeper" : "invite", w: designSid });
    setJoinedNow(true);
    setGot({ state: "ok", view: v });
    navigate(addressFor(v.id, who.ssid, designSid), { replace: true });
    // the joined view's first heading takes the focus, so the next Tab starts there
    window.setTimeout(() => document.getElementById("st-map")?.focus(), 50);
  };

  const head = (
    <header>
      <Link href="/space" className="wr-btn wr-btn-quiet -ml-3">
        Part of Space of Love
      </Link>
      <Eyebrow className="mt-2">{member ? SETTLE_COPY.eyebrow : SETTLE_COPY.invitedEyebrow}</Eyebrow>
      <h1 ref={top} tabIndex={-1} className="wr-title" style={{ outline: "none" }}>
        {view.name}
      </h1>
      {view.words ? <p className="wr-lead whitespace-pre-line">{view.words}</p> : null}
      <p className="wr-hint mt-1">
        {view.count === 0 ? "No domain has joined yet." : `${view.count} ${view.count === 1 ? "domain has" : "domains have"} joined.`}
        {view.who.keeper ? " You hold the keepers' link." : ""}
      </p>
      <CanonPanel panel={SETTLEMENT_PANEL} className="mt-4" />
    </header>
  );

  if (!member) {
    return shell(
      <>
        {head}
        <p className="mt-4">{SETTLE_COPY.invitedLead}</p>
        {who.ssid ? <JoinPanel id={view.id} ssid={who.ssid} initialSid={who.sid ?? undefined} prefer={begunFrom(view.id)} onJoined={joined} /> : null}
      </>,
    );
  }

  return shell(
    <TroubleContext.Provider value={spots}>
      {head}
      <p className="wr-hint mt-3" role="status">
        {joinedNow ? "Your design has joined. Your domain is on the map below." : ""}
      </p>
      {trouble?.at === PAGE ? (
        <Notice tone="care" title={false} className="mt-4">
          <p ref={pageTrouble} className="m-0" role="alert">
            {trouble.text}
          </p>
        </Notice>
      ) : null}
      {since?.id === view.id ? <SinceLastTime view={view} since={since.at} /> : null}

      <section aria-labelledby="st-map" className="mt-8">
        <h2 id="st-map" tabIndex={-1} className="m-0 text-[1.4rem] font-medium outline-offset-4">
          {SETTLE_COPY.mapTitle}
        </h2>
        <p className="wr-hint mt-1">{mapDomains.length ? SETTLE_COPY.mapHint : SETTLE_COPY.mapEmpty}</p>
        <div className="mt-3">
          <SettlementMap
            domains={mapDomains}
            common={view.common ?? { house: true, school: true, grove: true }}
            onOpen={setOpen}
            label={`${view.name}: a painted map of ${mapDomains.length} ${mapDomains.length === 1 ? "land" : "lands"} around the common clearing${view.common?.house ? ", with a common house" : ""}${view.common?.school ? " and a school" : ""}`}
          />
        </div>
      </section>

      {domains.length ? (
        <section aria-labelledby="st-domains" className="mt-8">
          <h2 id="st-domains" tabIndex={-1} className="m-0 text-[1.4rem] font-medium">
            {SETTLE_COPY.domainsTitle}
          </h2>
          <ul className="m-0 mt-3 grid list-none gap-3 p-0 sm:grid-cols-2">
            {domains.map((d) => (
              <Card as="li" key={d.id} tone={d.id === view.who.domainId ? "selected" : "plain"}>
                <h3 className="m-0 text-[1.15rem] font-semibold">
                  {d.goesBy}
                  {d.id === view.who.domainId ? <span className="wr-hint font-normal">{` (${SETTLE_COPY.yours})`}</span> : null}
                </h3>
                <p className="m-0 mt-1 text-[0.98rem] text-[var(--wr-soft)]">
                  {areaWords(d.areaM2)}. {SETTLE_COPY.lastSent} {sentWords(d.sentAt)}.
                </p>
                <ButtonRow className="mt-2">
                  <Button variant="outline" onClick={() => setOpen(d.id)} aria-label={`Open the land of ${d.goesBy}`}>
                    Open its land
                  </Button>
                </ButtonRow>
              </Card>
            ))}
          </ul>
        </section>
      ) : null}

      {me ? (
        <MyDomain
          view={view}
          me={me}
          who={who}
          busy={busy}
          act={act}
          onView={(v) => setGot({ state: "ok", view: v })}
          onStale={() => void load()}
          onLeft={() => {
            // gone from this browser's list too; only a keeper still needs the way in
            if (view.who.keeper) rememberJoined(view.id, null);
            else forgetSettlement(view.id);
            setGot({ state: "left" });
          }}
        />
      ) : null}

      {view.who.keeper && !me && who.ssid ? (
        // open by itself: a keeper's own land is the next thing the empty map asks for
        <details className="mt-6" open>
          <summary className="min-h-[44px] cursor-pointer py-2 text-[1.1rem] font-medium">{SETTLE_COPY.joinWithMine}</summary>
          <JoinPanel id={view.id} ssid={who.ssid} initialSid={who.sid ?? undefined} prefer={begunFrom(view.id)} title={SETTLE_COPY.joinWithMine} needLead={SETTLE_COPY.needDesignKeeper} onJoined={joined} />
        </details>
      ) : null}

      <Gatherings view={view} busy={busy} act={actOk} designBase={who.sid ? `/w/${who.sid}` : undefined} />

      {view.who.keeper ? (
        <KeeperTools
          view={view}
          who={who}
          busy={busy}
          act={act}
          onClosed={() => {
            forgetSettlement(view.id);
            setGot({ state: "closed" });
          }}
        />
      ) : null}

      <Sheet open={!!opened} onClose={() => setOpen(null)} title={opened ? `${opened.goesBy}${opened.id === view.who.domainId ? " (yours)" : ""}` : ""}>
        {opened ? <DomainCopy settlementId={view.id} domain={opened} who={who} /> : null}
      </Sheet>
    </TroubleContext.Provider>,
  );
}
