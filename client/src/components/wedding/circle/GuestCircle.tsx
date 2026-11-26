/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The circle as a household or an open guest sees it: their own gifts, the
 * land with every claimed spot lit, the list of gifts by kind with what is
 * left, and a place to offer something else, with what became of earlier
 * offers.
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Button, Card, Chip, Empty, Field, Notice, Page, TextArea } from "@/components/wedding/kit";
import LandMap, { MapFrame } from "@/components/wedding/map";
import { useStage } from "@/components/wedding/nav";
import { STAGE_COPY } from "@shared/wedding/copy";
import { leftToClaim, rowShares } from "@shared/wedding/land";
import { LIMITS, type Item, type Offer } from "@shared/wedding/types";
import { useCircleData } from "./data";
import { RoundDate } from "./BooksGifts";
import { cap, dateWords, giftLists, leftWords, OFFER_FLAG, offerState, stretchWords } from "./helpers";
import { Plain, useRememberedName, useTry } from "./ui";

export default function GuestCircle() {
  const { view, items, claims, spots, claimed, mine, byId, couple, w } = useCircleData();
  const { href, go } = useStage();
  const c = STAGE_COPY.circle;
  const [onlyOpen, setOnlyOpen] = useState(false);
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

  const all = giftLists(items.filter((i) => i.gift.open), w);
  const stillOpen = (i: Item) => leftToClaim(i, claims) > 0;
  const groups = all.map((g) => ({ ...g, items: onlyOpen ? g.items.filter(stillOpen) : g.items })).filter((g) => g.items.length > 0);
  const openCount = all.reduce((n, g) => n + g.items.filter(stillOpen).length, 0);
  const total = all.reduce((n, g) => n + g.items.length, 0);

  return (
    <Page eyebrow={`${couple}'s circle`} title={c.title} lead={c.lead} hand={c.hand} wide>
      {mine.length > 0 ? (
        <section aria-labelledby="your-gifts" className="mb-8">
          <h2 id="your-gifts" className="m-0 mb-3 text-2xl font-medium">
            Your gifts
          </h2>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {mine.map((cl) => {
              const it = byId.get(cl.itemId);
              if (!it) return null;
              const share = rowShares(it, claims).find((s) => s.claimId === cl.id);
              return (
                <li key={cl.id}>
                  <Card tone="selected" as="article">
                    <p className="m-0 flex items-start justify-between gap-3">
                      <span className="text-lg font-semibold">{stretchWords(it, share, cl.qty)}</span>
                      {spots[it.id] !== undefined ? <SpotDisc n={spots[it.id]} small /> : null}
                    </p>
                    <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
                      {cl.pending ? `Waiting for ${couple} to answer.` : spots[it.id] !== undefined ? `${cap(w.dawn)} you will stand on spot ${spots[it.id]}.` : `Bring it to the gate ${w.dawn}.`}
                      {it.row && share ? ` Your stretch is plants ${share.from} to ${share.to}.` : ""}
                    </p>
                    <div className="wr-btnrow" style={{ marginTop: 10 }}>
                      <Button variant="outline" href={href("circle", it.id)}>
                        Open this gift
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
                setSaid(it?.gift.open ? "" : `${it?.label ?? "That"} is part of the land, not a gift.`);
              }}
              calloutAction={(id) => (byId.get(id)?.gift.open ? { label: "Open this gift", run: () => go("circle", id) } : null)}
              label="Map of the land. Lit spots are gifts someone is bringing. Press one to open it."
            />
          </MapFrame>
          <p className="wr-hint" role="status" style={{ margin: "6px 0 0", minHeight: "1.4em" }}>
            {said || "Tap a spot to open that gift. A lit spot has someone bringing it."}
          </p>
        </section>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-2xl font-medium">The gifts</h2>
            <div className="flex gap-2">
              <Chip onClick={() => setOnlyOpen(false)} pressed={!onlyOpen}>
                All · {total}
              </Chip>
              <Chip onClick={() => setOnlyOpen(true)} pressed={onlyOpen} tone={onlyOpen ? "forest" : "plain"}>
                Still open · {openCount}
              </Chip>
            </div>
          </div>
          {groups.length === 0 ? (
            <div className="mt-4">
              <Empty>{total === 0 ? "No gifts are open yet. Come back soon." : "Every gift has someone bringing it. Thank you. You can still offer something else, below."}</Empty>
            </div>
          ) : (
            groups.map((g) => (
              <section key={g.key} aria-label={g.label} className="mt-5">
                {g.round ? (
                  <>
                    {g.heading ? <h3 className="m-0 mb-1 text-lg font-semibold">{g.heading}</h3> : null}
                    {g.title ? <p className="m-0 mb-1 font-medium">{g.title}</p> : null}
                    <RoundDate round={g.round} />
                  </>
                ) : (
                  <h3 className="m-0 mb-2 text-lg font-semibold">{g.title}</h3>
                )}
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {g.items.map((it) => (
                    <li key={it.id}>
                      <GiftRow item={it} />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>

      <section ref={elseRef} id="something-else" aria-labelledby="else-h" className="mt-10">
        <OfferBox />
      </section>
      <p className="mt-8 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
        No money moves through this page. Gifts are trees, tools and helping hands.
      </p>
    </Page>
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
  const { claims, spots, mine, byId } = useCircleData();
  const { href } = useStage();
  void byId;
  const held = mine.filter((m) => m.itemId === item.id);
  return (
    <Link
      href={href("circle", item.id)}
      className="flex min-h-[44px] items-center justify-between gap-3 rounded-[10px] border-[1.5px] px-3 py-2 no-underline"
      style={{ borderColor: held.length ? "var(--wr-forest)" : "var(--wr-line-strong)", background: held.length ? "var(--wr-sage)" : "var(--wr-card)", color: "var(--wr-ink)" }}
    >
      <span className="min-w-0">
        <span className="block font-medium">{item.label}</span>
        <span className="block text-[0.92rem]" style={{ color: "var(--wr-soft)" }}>
          {held.length ? "You are bringing this. " : ""}
          {leftWords(item, claims)}
          {spots[item.id] !== undefined ? ` · spot ${spots[item.id]}` : ""}
          {item.gift.date ? ` · ${dateWords(item.gift.date, { year: false })}` : ""}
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
  const { view, couple } = useCircleData();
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
      <h2 id="else-h" className="m-0 text-2xl font-medium">
        Something else
      </h2>
      <p className="m-0 mt-1">If your heart says something that is not on the list, tell {couple}. A song, a seedling from your own tree, a loaf, a day of work.</p>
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
              Send it to {couple}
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
          <h3 className="m-0 mb-2 text-lg font-semibold">Your offers</h3>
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
        {state === "waiting" ? `Waiting for ${couple} to read it.` : null}
        {state === "declined" ? w.declined(couple) : null}
        {state === "placed" ? (
          <>
            {couple} placed it on the map{placed ? <>: <a href={href("circle", placed.id)} style={{ color: "var(--wr-forest)", textDecoration: "underline" }}>{placed.label}</a></> : ""}. Thank you.
          </>
        ) : null}
      </p>
    </div>
  );
}
