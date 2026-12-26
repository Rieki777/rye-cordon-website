/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The circle as a household or an open guest sees it: their own gifts, the
 * land with every claimed spot lit, the list of gifts by kind with what is
 * left, and a place to offer something else, with what became of earlier
 * offers. A long list opens on the trees and handmade gifts a person can
 * picture; the stretches of the fence and the plantings for later seasons
 * wait folded under their count. What a person opened stays open while they
 * go to a gift and back.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "wouter";
import { Button, Card, Chip, Empty, Field, Notice, Page, TextArea } from "@/components/wedding/kit";
import LandMap, { MapFrame } from "@/components/wedding/map";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { WHERE, walkToSpot } from "@shared/wedding/dayWords";
import { STAGE_COPY } from "@shared/wedding/copy";
import { leftToClaim, rowShares } from "@shared/wedding/land";
import { LIMITS, type Item, type Offer } from "@shared/wedding/types";
import { useCircleData } from "./data";
import { RoundDate } from "./BooksGifts";
import { bringTo, cap, dateBeside, giftLists, leftWords, OFFER_FLAG, offerState, roundClock, stretchWords, type GiftList } from "./helpers";
import { Plain, useRememberedName, useTry } from "./ui";

/** More gifts than this, and the fence and the later seasons are folded. */
const LONG_LIST = 12;
const isFence = (i: Item) => i.role === "fence-tree" || i.role === "fence-shrub";
const FENCE_FOLD = { title: "The living fence", lead: "A hedge of trees and shrubs grows all the way around the land. Each row here is one stretch of it: open one, and choose how many plants you will bring." };

/**
 * How this person left the list, for as long as the tab is open: the folds
 * they opened, and All or Still open once they chose. Without it, everyone
 * who compares two stretches of the fence finds the fold shut each time they
 * come back. Kept apart for each wedding and, in the sample, for each view.
 */
interface ListLeft {
  open: Set<string>;
  onlyOpen?: boolean;
}
const left = new Map<string, ListLeft>();

function useListLeft(): ListLeft {
  const { base, suffix = "", view } = useWedding();
  const key = `${base}${suffix} ${view.role}`;
  if (!left.has(key)) left.set(key, { open: new Set() });
  return left.get(key)!;
}

export default function GuestCircle() {
  const { view, items, claims, spots, claimed, mine, byId, couple, w } = useCircleData();
  const { href, go } = useStage();
  const c = { ...w.guest.circle, title: STAGE_COPY.circle.title };
  const [said, setSaid] = useState("");
  const elseRef = useRef<HTMLElement>(null);

  // arriving from "Something else" on the invitation: start at the place to offer
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(OFFER_FLAG)) {
        window.sessionStorage.removeItem(OFFER_FLAG);
        elseRef.current?.scrollIntoView({ block: "start" });
        elseRef.current?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
      }
    } catch {
      /* no storage, no jump */
    }
  }, []);

  const all = giftLists(items.filter((i) => i.gift.open), w, roundClock(view));
  const stillOpen = (i: Item) => leftToClaim(i, claims) > 0;
  // it opens on what is still open, while anything is
  const kept = useListLeft();
  const [onlyOpen, setOnlyOpen] = useState(() => kept.onlyOpen ?? all.some((g) => g.items.some(stillOpen)));
  const show = (only: boolean) => {
    kept.onlyOpen = only;
    setOnlyOpen(only);
  };
  const groups = all.map((g) => ({ ...g, items: onlyOpen ? g.items.filter(stillOpen) : g.items })).filter((g) => g.items.length > 0);
  const openCount = all.reduce((n, g) => n + g.items.filter(stillOpen).length, 0);
  const total = all.reduce((n, g) => n + g.items.length, 0);

  // a long list: the fence's stretches and the later seasons fold, as long as something is left to see without them
  const shownCount = groups.reduce((n, g) => n + g.items.length, 0);
  const near = groups.filter((g) => !g.round).map((g) => ({ ...g, items: g.items.filter((i) => !isFence(i)) })).filter((g) => g.items.length > 0);
  const fold = shownCount > LONG_LIST && near.length > 0;
  const open = fold ? near : groups;
  const fence = fold ? groups.filter((g) => !g.round).flatMap((g) => g.items.filter(isFence)) : [];
  const later = fold ? groups.filter((g) => g.round) : [];
  // with every gift shown, a fold says both numbers, so the count matches what opens
  const foldCount = (list: Item[]) => {
    const n = list.filter(stillOpen).length;
    return `${onlyOpen ? n : n === list.length ? `All ${n}` : `${n} of ${list.length}`} still open`;
  };

  return (
    <Page eyebrow={`${couple}'s circle`} title={c.title} lead={c.lead} hand={c.hand} wide>
      {mine.length > 0 ? (
        <section aria-labelledby="your-gifts" className="mb-8">
          <h2 id="your-gifts" className="m-0 mb-3 text-2xl font-medium">
            {w.bring.yours}
          </h2>
          {/* lane LOC: one page with all of them on the map, and the walk from the gate */}
          <div className="mb-3" data-where-link>
            <Button href={href("day")}>{WHERE.title}</Button>
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {mine.map((cl) => {
              const it = byId.get(cl.itemId);
              if (!it) return null;
              const share = rowShares(it, claims).find((s) => s.claimId === cl.id);
              return (
                <li key={cl.id}>
                  <Card tone="selected" as="article">
                    <p className="m-0 flex items-start justify-between gap-3">
                      <span className="text-lg font-semibold">{cap(stretchWords(it, share, cl.qty))}</span>
                      {spots[it.id] !== undefined ? <SpotDisc n={spots[it.id]} small /> : null}
                    </p>
                    <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
                      {cl.pending ? w.bring.waitingAnswer : spots[it.id] !== undefined ? walkToSpot(w.dawn, spots[it.id], !!(it.row && share)) : bringTo(it, view.day, w)}
                      {it.row && share ? ` Your stretch is plants ${share.from} to ${share.to}.` : ""}
                    </p>
                    <div className="wr-btnrow" style={{ marginTop: 10 }}>
                      <Button variant="outline" href={href("circle", it.id)}>
                        {w.bring.open}
                      </Button>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section aria-labelledby="the-land" className="lg:sticky lg:top-4 lg:self-start">
          <h2 id="the-land" className="m-0 mb-3 text-2xl font-medium">
            The land
          </h2>
          <MapFrame plan={view.plan}>
            <LandMap
              plan={view.plan}
              season="spring"
              years={5}
              spots={spots}
              claimed={claimed}
              onItem={(id) => {
                const it = byId.get(id);
                setSaid(it?.gift.open ? "" : w.bring.notOpen(it?.label ?? "That"));
              }}
              calloutAction={(id) => (byId.get(id)?.gift.open ? { label: w.bring.open, run: () => go("circle", id) } : null)}
              label={w.bring.mapLabel}
            />
          </MapFrame>
          <p className="wr-hint" role="status" style={{ margin: "6px 0 0", minHeight: "1.4em" }}>
            {said || w.bring.mapHint}
          </p>
        </section>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-2xl font-medium">{w.bring.all}</h2>
            <div className="flex gap-2">
              <Chip onClick={() => show(false)} pressed={!onlyOpen}>
                All · {total}
              </Chip>
              <Chip onClick={() => show(true)} pressed={onlyOpen} tone={onlyOpen ? "forest" : "plain"}>
                Still open · {openCount}
              </Chip>
            </div>
          </div>
          {open.length > 0 ? (
            <GiftSection list={open[0]} />
          ) : (
            <div className="mt-4">
              <Empty>{total === 0 ? w.bring.noneOpen : w.bring.allTaken}</Empty>
            </div>
          )}
          {/* right after the first list, so nobody has to pass every gift to say "something else". It keeps this one place
              in the page whatever the lists above and below it do, so words half written in it are never lost to a refresh */}
          <section ref={elseRef} id="something-else" aria-labelledby="else-h" className="mt-6">
            <OfferBox />
          </section>
          {open.slice(1).map((g) => (
            <GiftSection key={g.key} list={g} />
          ))}
          {fence.length > 0 ? (
            <GiftFold name="fence" title={FENCE_FOLD.title} count={foldCount(fence)}>
              <p className="m-0 mb-3 mt-2 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
                {FENCE_FOLD.lead}
              </p>
              <GiftRows items={fence} />
            </GiftFold>
          ) : null}
          {later.length > 0 ? (
            <GiftFold name="later" title={w.groups.later} count={foldCount(later.flatMap((g) => g.items))}>
              {later.map((g) => (
                <GiftSection key={g.key} list={{ ...g, heading: undefined }} />
              ))}
            </GiftFold>
          ) : null}
        </div>
      </div>

      <p className="mt-8 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
        {w.bring.noMoney}
      </p>
    </Page>
  );
}

/** One list under its heading. A later round's own name sits under the group's, with the day called for it. */
function GiftSection({ list }: { list: GiftList }) {
  return (
    <section aria-label={list.label} className="mt-5">
      {list.round ? (
        <>
          {list.heading ? <h3 className="m-0 mb-1 text-lg font-semibold">{list.heading}</h3> : null}
          {list.title ? <p className="m-0 mb-1 font-medium">{list.title}</p> : null}
          <RoundDate round={list.round} />
        </>
      ) : (
        <h3 className="m-0 mb-2 text-lg font-semibold">{list.title}</h3>
      )}
      <GiftRows items={list.items} />
    </section>
  );
}

function GiftRows({ items }: { items: Item[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((it) => (
        <li key={it.id}>
          <GiftRow item={it} />
        </li>
      ))}
    </ul>
  );
}

/** A long part of the list, folded under its name and how much of it is still open. */
function GiftFold({ name, title, count, children }: { name: string; title: string; count: string; children: ReactNode }) {
  const kept = useListLeft();
  // read once: open from the first draw, so the page is as tall as it was and Back can land on the row they came from
  const [startOpen] = useState(() => kept.open.has(name));
  return (
    <details className="wr-fold" data-gift-fold={name} open={startOpen} onToggle={(e) => (e.currentTarget.open ? kept.open.add(name) : kept.open.delete(name))}>
      <summary>
        <h3 className="m-0 min-w-0 flex-1 text-lg font-semibold">{title}</h3>
        <span className="flex-none text-[0.95rem]" style={{ color: "var(--wr-soft)", fontWeight: 400 }}>
          {count}
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}

/** The stake number in a gold ring, as on the printed cards. */
export function SpotDisc({ n, small }: { n: number; small?: boolean }) {
  const size = small ? 44 : 54;
  return (
    <span
      role="img"
      aria-label={`Spot ${n}`}
      className="inline-flex flex-none items-center justify-center rounded-full font-semibold"
      style={{ width: size, height: size, border: "2px solid var(--wr-gold)", background: "var(--wr-gold-wash)", fontSize: small ? "1.1rem" : "1.4rem" }}
    >
      {n}
    </span>
  );
}

function GiftRow({ item }: { item: Item }) {
  const { view, claims, spots, mine } = useCircleData();
  const { href } = useStage();
  const held = mine.filter((m) => m.itemId === item.id);
  return (
    <Link
      href={href("circle", item.id)}
      className="flex min-h-[44px] items-center justify-between gap-3 rounded-[10px] border-[1.5px] px-3 py-2 no-underline"
      style={{ borderColor: held.length ? "var(--wr-forest)" : "var(--wr-line-strong)", background: held.length ? "var(--wr-sage)" : "var(--wr-card)", color: "var(--wr-ink)" }}
    >
      <span className="min-w-0">
        <span className="block font-medium">{cap(item.label)}</span>
        <span className="block text-[0.92rem]" style={{ color: "var(--wr-soft)" }}>
          {held.length ? "You are bringing this. " : ""}
          {leftWords(item, claims)}
          {spots[item.id] !== undefined ? ` · spot ${spots[item.id]}` : ""}
          {item.gift.date ? ` · ${dateBeside(item.gift.date, view.day)}` : ""}
        </span>
      </span>
      <span aria-hidden style={{ color: "var(--wr-forest)", textDecoration: "underline" }}>
        &rsaquo;
      </span>
    </Link>
  );
}

/* ---------------- something else ---------------- */

function OfferBox() {
  const { view, w } = useCircleData();
  const { run, busy, why } = useTry();
  const [name, setName] = useRememberedName();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [sent, setSent] = useState(false);
  const offers = view.circle.offers;

  const send = async () => {
    if (!name.trim() || !text.trim()) {
      setEmpty(true);
      return;
    }
    setEmpty(false);
    const r = await run({ step: "offer.add", name: name.trim(), text: text.trim() });
    if (r) {
      setText("");
      setSent(true);
    }
  };

  return (
    <Card tone="gold">
      {/* one of the gifts, not a part of the page beside them: the lists after it still belong to "The gifts" */}
      <h3 id="else-h" className="m-0 text-2xl font-medium">
        Something else
      </h3>
      <p className="m-0 mt-1">{w.bring.offerLead}</p>
      {!open && offers.length === 0 ? (
        <div className="wr-btnrow">
          <Button onClick={() => setOpen(true)}>Offer something from the heart</Button>
        </div>
      ) : (
        <form
          className="mt-4 flex flex-col gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Field label="Your name" value={name} maxLength={LIMITS.name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" error={empty && !name.trim() ? "Add your name so they know who it is from." : undefined} />
          <TextArea
            label="What would you like to bring?"
            hint="A few words are plenty. Plain words only: no web addresses."
            rows={3}
            value={text}
            maxLength={LIMITS.note}
            onChange={(e) => {
              setText(e.target.value);
              setSent(false);
            }}
            error={empty && !text.trim() ? "Write a few words about it." : undefined}
          />
          {why ? (
            <Notice tone="care" title={false}>
              {why}
            </Notice>
          ) : null}
          <div className="wr-btnrow" style={{ marginTop: 0 }}>
            <Button type="submit" disabled={busy}>
              {w.bring.offerSend}
            </Button>
            {sent ? (
              <span role="status" style={{ color: "var(--wr-forest)", textDecoration: "underline" }}>
                Sent. Thank you.
              </span>
            ) : null}
          </div>
        </form>
      )}

      {offers.length > 0 ? (
        <div className="mt-6">
          <h4 className="m-0 mb-2 text-lg font-semibold">Your offers</h4>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {offers.map((o) => (
              <li key={o.id}>
                <OfferLine offer={o} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

function OfferLine({ offer }: { offer: Offer }) {
  const { byId, couple, w } = useCircleData();
  const { href } = useStage();
  const state = offerState(offer);
  const placed = offer.placedItemId ? byId.get(offer.placedItemId) : undefined;
  return (
    <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--wr-line-strong)", background: "var(--wr-card)" }}>
      <p className="m-0" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.45rem", lineHeight: 1.2 }}>
        <Plain>{offer.text}</Plain>
      </p>
      <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
        {state === "waiting" ? w.bring.waitingRead : null}
        {state === "declined" ? w.declined(couple) : null}
        {state === "placed" ? (
          <>
            {w.bring.placed}{placed ? <>: <Link href={href("circle", placed.id)} style={{ color: "var(--wr-forest)", textDecoration: "underline" }}>{placed.label}</Link></> : ""}. Thank you.
          </>
        ) : null}
      </p>
    </div>
  );
}
