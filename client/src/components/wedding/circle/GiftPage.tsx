/** @jsxRuntime automatic @jsxImportSource react */
/*
 * One gift, for a household or an open guest: what it is and where it
 * stands, what to bring, how to carry it, the small gifts at its foot, the
 * form to claim it, and after claiming, the spot to stand on and the walk
 * there. Also "This one is mine" for a gift claimed on an earlier phone.
 */

import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Button, Card, Empty, Eyebrow, Field, Notice, TextArea } from "@/components/wedding/kit";
import LandMap, { MapFrame } from "@/components/wedding/map";
import { useStage } from "@/components/wedding/nav";
import { WHERE, isFirstNight, roundName, seedKind } from "@shared/wedding/dayWords";
import { leftToClaim, rowShares, walkTo } from "@shared/wedding/land";
import { LIMITS, ROLE_KIND, type ClaimView, type Item } from "@shared/wedding/types";
import { useCircleData } from "./data";
import { SpotDisc } from "./GuestCircle";
import { FirstNightLine, RoundDate } from "./BooksGifts";
import { bringTo, bringWords, cap, careLine, dateWords, laterPlanting, leftWords, partnerSentence, stretchWords } from "./helpers";
import { SeedNote } from "./ui";
import { AskFirst, FindIt, Plain, Stepper, useRememberedName, useTry } from "./ui";
import { namingKind } from "@shared/wedding/terms";

export default function GiftPage({ id }: { id: string }) {
  const { view, items, claims, spots, claimed, mine, byId, couple, w } = useCircleData();
  const { href } = useStage();
  const item = byId.get(id);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);
  // a press here swaps one card for another: the view and the focus go to the one it brought (the thank you, or the form again)
  const [arrive, setArrive] = useState<{ at: "held-h" | "claim-h" } | null>(null);
  useEffect(() => {
    const head = arrive && document.getElementById(arrive.at);
    if (!head) return;
    head.focus({ preventScroll: true });
    // all of the card where it fits, and always its first line
    head.closest("section")?.scrollIntoView({ block: "nearest" });
    head.scrollIntoView({ block: "nearest" });
  }, [arrive]);
  const onMine = () => setArrive({ at: "held-h" });
  // (somebody who brings another part of the same thing goes to the card that says so: there is no form in front of them)
  const onGone = () => setArrive({ at: mine.filter((c) => c.itemId === id).length > 1 ? "held-h" : "claim-h" });

  if (!item || !item.gift.open) {
    return (
      <div className="wr wr-page">
        <Empty action={<Button href={href("circle")}>{w.bring.goneButton}</Button>}>{w.bring.gone}</Empty>
      </div>
    );
  }

  const left = leftToClaim(item, claims);
  const spot = spots[item.id];
  const held = mine.filter((c) => c.itemId === item.id);
  const others = claims.filter((c) => c.itemId === item.id && !c.mine);
  const parent = item.companionOf ? byId.get(item.companionOf) : undefined;
  const small = items.filter((i) => i.companionOf === item.id && i.gift.open);
  const pair = partnerSentence(item, items);
  const care = careLine(item);
  const plant = ROLE_KIND[item.role] === "plant";
  const seed = seedKind(item);
  const date = dateWords(item.gift.date);

  return (
    <div className="wr wr-page">
      <nav aria-label="Back" className="mb-3">
        <Link href={parent && parent.gift.open ? href("circle", parent.id) : href("circle")} className="inline-flex min-h-[44px] items-center" style={{ color: "var(--wr-forest)" }}>
          &lsaquo; {parent && parent.gift.open ? parent.label : w.bring.back}
        </Link>
      </nav>
      <Eyebrow className="!m-0">{couple}&apos;s circle · {w.bring.one}</Eyebrow>
      <div className="mt-2 flex items-center justify-between gap-3">
        <h1 className="wr-title m-0" style={{ fontSize: "clamp(1.6rem, 6vw, 2.2rem)" }}>
          {cap(item.label)}
        </h1>
        {spot !== undefined ? <SpotDisc n={spot} /> : null}
      </div>
      {spot !== undefined ? (
        <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
          Spot {spot} on the land.
        </p>
      ) : null}

      <dl className="m-0 mt-4">
        <Fact term="Bring">
          {item.role === "work" ? "Your hands" : bringWords(item, namingKind(view.plan))}
          {item.qty > 1 ? `. ${leftWords(item, claims)}.` : left === 0 && held.length === 0 ? ". Someone is bringing this one." : "."}
        </Fact>
        {pair ? <Fact term="Which">{pair}</Fact> : null}
        {item.gift.findIt || plant ? (
          <Fact term="Find it">
            {item.gift.findIt ? (
              <>
                <FindIt note={item.gift.findIt} />
                {plant ? " " : ""}
              </>
            ) : null}
            {plant ? "Ask a local nursery what does well near you." : null}
          </Fact>
        ) : null}
        {care ? <Fact term="Carry it">{care}</Fact> : null}
        {seed ? (
          <Fact term="The books">
            <SeedNote kind={seed} />
          </Fact>
        ) : null}
        {isFirstNight(item) ? (
          <Fact term="The books">
            <FirstNightLine />
          </Fact>
        ) : null}
        {date ? <Fact term="The date">{date}</Fact> : null}
        {item.gift.note && (view.plan.kind !== "land" || view.plan.plantingDay) ? (
          <Fact term={w.bring.fromUs}>
            <Plain>{item.gift.note}</Plain>
          </Fact>
        ) : null}
      </dl>

      {item.gift.talkFirst && held.length === 0 ? (
        <div className="mt-4">
          <Notice tone="ask" title={w.bring.talkFirst}>
            {w.bring.talkFirstBody}
          </Notice>
        </div>
      ) : null}

      {held.length > 0 ? (
        <section aria-labelledby="held-h" className="mt-6">
          <Card tone="selected">
            <h2 id="held-h" tabIndex={-1} className="m-0 text-xl font-semibold outline-none">
              {held.every((c) => c.pending) ? "You have asked to bring this" : "You are bringing this"}
            </h2>
            <ul className="m-0 mt-2 flex list-none flex-col gap-4 p-0">
              {held.map((c) => (
                <li key={c.id}>
                  <MyClaim claim={c} item={item} onGone={onGone} />
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}

      {others.length > 0 ? (
        <section aria-labelledby="who-h" className="mt-6">
          <h2 id="who-h" className="m-0 mb-2 text-lg font-semibold">
            Who is bringing this
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {others.map((c) => (
              <li key={c.id}>
                <OtherClaim claim={c} item={item} onMine={onMine} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {small.length > 0 ? (
        <section aria-labelledby="small-h" className="mt-6">
          <h2 id="small-h" className="wr-eyebrow" style={{ margin: "0 0 8px" }}>
            {w.bring.small}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {small.map((s) => (
              <li key={s.id}>
                <SmallRow item={s} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {left > 0 ? (
        <ClaimForm item={item} left={left} heldQty={held.reduce((n, c) => n + c.qty, 0)} onMine={onMine} />
      ) : held.length === 0 ? (
        <div className="mt-6">
          <Notice tone="good" title={false}>
            Someone is bringing every part of this one. Have a look at what is still open.
          </Notice>
          <div className="wr-btnrow">
            <Button href={href("circle")}>See what is still open</Button>
          </div>
        </div>
      ) : null}

      {item.at ? (
        <section aria-label="Where it stands" className="mt-8">
          <MapFrame plan={view.plan}>
            <LandMap plan={view.plan} season="spring" years={5} spots={spots} claimed={claimed} highlight={[item.id]} label={`The land from above, with ${item.label} ringed in gold.`} />
          </MapFrame>
        </section>
      ) : null}
    </div>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 border-b border-dashed py-2" style={{ borderColor: "#d9cba9" }}>
      <dt className="wr-eyebrow" style={{ margin: 0, paddingTop: 4 }}>
        {term}
      </dt>
      <dd className="m-0">{children}</dd>
    </div>
  );
}

function SmallRow({ item }: { item: Item }) {
  const { claims } = useCircleData();
  const { href } = useStage();
  const left = leftToClaim(item, claims);
  const who = claims.filter((c) => c.itemId === item.id);
  const first = who.find((c) => c.name)?.name;
  return (
    <Link
      href={href("circle", item.id)}
      className="flex min-h-[44px] items-center justify-between gap-3 rounded-[10px] border-[1.5px] px-3 py-2 no-underline"
      style={{ borderColor: "var(--wr-line-strong)", background: "var(--wr-card)", borderStyle: left === 0 ? "dashed" : "solid", color: "var(--wr-ink)" }}
    >
      <span>{cap(item.label)}</span>
      <span className="flex-none text-[0.92rem]" style={{ color: "var(--wr-soft)" }}>
        {left === 0 ? (first ? `${first}'s` : "taken") : item.qty > 1 && left < item.qty ? `${left} left` : "open"}
      </span>
    </Link>
  );
}

/* ---------------- a claim that is mine ---------------- */

function MyClaim({ claim, item, onGone }: { claim: ClaimView; item: Item; onGone: () => void }) {
  const { view, claims, spots, w } = useCircleData();
  const { href } = useStage();
  const { run, busy, why } = useTry();
  const spot = spots[item.id];
  const share = rowShares(item, claims).find((s) => s.claimId === claim.id);
  return (
    <div>
      {item.qty > 1 || item.row ? <p className="m-0 font-semibold">{item.role === "work" ? cap(stretchWords(item, share, claim.qty)) : stretchWords(item, share, claim.qty)}</p> : null}
      {claim.pending ? (
        <p className="m-0 mt-1">
          {w.bring.asked}
          {spot !== undefined ? (item.row && share ? ` If they say yes, ${w.dawn} you will stand along your own stretch of row ${spot}.` : ` If they say yes, ${w.dawn} you will stand on spot ${spot}, holding it.`) : ""}
        </p>
      ) : laterPlanting(item) ? (
        <>
          <p className="m-0 mt-1">{bringTo(item, view.day, w)}</p>
          <RoundDate round={roundName(item)} />
        </>
      ) : (
        <p className="m-0 mt-1">
          {spot !== undefined
            ? item.row && share
              ? `${cap(w.dawn)} you will stand along your own stretch of row ${spot}, the plants written above, holding them.`
              : `${cap(w.dawn)} you will stand on spot ${spot}, holding it.`
            : bringTo(item, view.day, w)}
        </p>
      )}
      {item.at ? <p className="m-0 mt-2">{walkTo(item, view.plan)}</p> : null}
      {/* lane LOC: all of this person's spots on one page */}
      {!claim.pending ? (
        <div className="wr-btnrow" style={{ marginTop: 8 }}>
          <Button variant="outline" href={href("day")}>
            {WHERE.title}
          </Button>
        </div>
      ) : null}
      {claim.note ? (
        <p className="m-0 mt-2 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          Your note: <Plain>{claim.note}</Plain>
        </p>
      ) : null}
      {why ? (
        <div className="mt-2">
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        </div>
      ) : null}
      <div className="wr-btnrow" style={{ marginTop: 10 }}>
        <AskFirst
          label="I can no longer bring this"
          yes="Yes, let it go"
          question={`Let this one go? It goes back to open, and someone else can choose it.`}
          disabled={busy}
          onYes={async () => {
            if (await run({ step: "claim.release", id: claim.id })) onGone();
          }}
        />
      </div>
    </div>
  );
}

/* ---------------- a claim that is someone else's ---------------- */

function OtherClaim({ claim, item, onMine }: { claim: ClaimView; item: Item; onMine: () => void }) {
  const { w } = useCircleData();
  const { run, busy, why } = useTry();
  const [asking, setAsking] = useState(false);
  const [name, setName] = useRememberedName();
  const [email, setEmail] = useState("");
  const [empty, setEmpty] = useState(false);
  return (
    <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--wr-line)", background: "var(--wr-card)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {claim.name ?? "Someone"}
          {item.qty > 1 ? ` is bringing ${claim.qty}` : " is bringing it"}
        </span>
        {!asking ? (
          <Button variant="quiet" onClick={() => setAsking(true)}>
            This one is mine
          </Button>
        ) : null}
      </div>
      {asking ? (
        <form
          className="mt-2 flex flex-col gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) {
              setEmpty(true);
              return;
            }
            void run({ step: "claim.mine", id: claim.id, name: name.trim(), ...(email.trim() ? { email: email.trim() } : {}) }).then((r) => {
              if (!r) return;
              setAsking(false);
              onMine();
            });
          }}
        >
          <Field label="The name you used when you chose it" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} error={empty && !name.trim() ? "Type the name you used." : undefined} />
          <Field label="The email you gave when you chose it (if you gave one)" type="email" value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} hint={`${w.bring.onlyKeepers} It is how the page knows it is you.`} />
          {why ? (
            <Notice tone="care" title={false}>
              {w.bring.noMatch}
            </Notice>
          ) : null}
          <div className="wr-btnrow" style={{ marginTop: 0 }}>
            <Button type="submit" disabled={busy}>
              This one is mine
            </Button>
            <Button variant="quiet" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/* ---------------- the claim form ---------------- */

function ClaimForm({ item, left, heldQty, onMine }: { item: Item; left: number; heldQty: number; onMine: () => void }) {
  const { w } = useCircleData();
  const { run, busy, why } = useTry();
  const [name, setName] = useRememberedName();
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [empty, setEmpty] = useState(false);
  const [more, setMore] = useState(false);
  const share = item.qty > 1;
  const many = Math.min(qty, left);

  const send = async () => {
    if (!name.trim()) {
      setEmpty(true);
      return;
    }
    setEmpty(false);
    const r = await run({
      step: "claim.add",
      itemId: item.id,
      qty: many,
      name: name.trim(),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(email.trim() ? { email: email.trim() } : {}),
    });
    if (r) {
      setMore(false);
      setNote("");
      setEmail("");
      setQty(1);
      onMine();
    }
  };

  // someone who already brings part of this is told what is left, and the form waits until they ask for it
  if (heldQty > 0 && !more) {
    return (
      <Card as="section" aria-label="What is still open" className="mt-6">
        <p className="m-0 text-[1.05rem]">
          You are bringing {heldQty} of the {item.qty}. {left} {left === 1 ? "is" : "are"} still open.
        </p>
        <div className="wr-btnrow">
          <Button variant="outline" aria-label={`Bring more of ${item.label}`} onClick={() => setMore(true)}>
            Bring more of this
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card as="section" aria-labelledby="claim-h" className="mt-6">
      <h2 id="claim-h" tabIndex={-1} className="m-0 text-xl font-semibold outline-none">
        {item.gift.talkFirst ? w.bring.askTitle : share ? "Choose how many you will bring" : "I will bring this"}
      </h2>
      <form
        className="mt-3 flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <Field label="Your name" value={name} maxLength={LIMITS.name} onChange={(e) => setName(e.target.value)} autoComplete="name" error={empty && !name.trim() ? w.bring.nameMissing : undefined} />
        {share ? (
          <div>
            <p className="wr-label" id="qty-l" style={{ margin: "0 0 6px" }}>
              How many will you bring?
            </p>
            <Stepper label="How many will you bring" value={many} max={left} onChange={setQty} />
            <p className="wr-hint" style={{ margin: "6px 0 0" }}>
              {left} of {item.qty} {item.role === "work" ? "pairs of hands " : ""}still to come.
              {item.row ? " You will get your own stretch of the row, with its own spot numbers." : ""}
            </p>
          </div>
        ) : null}
        <TextArea label={w.bring.noteLabel} rows={2} value={note} maxLength={LIMITS.note} onChange={(e) => setNote(e.target.value)} hint="Which variety, when you can arrive, anything they should know." />
        <Field
          label={w.bring.emailLabel}
          type="email"
          value={email}
          autoComplete="email"
          onChange={(e) => setEmail(e.target.value)}
          hint="So they can write to you about it. Nobody else sees it."
        />
        {why ? (
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        ) : null}
        <div className="wr-btnrow" style={{ marginTop: 0 }}>
          <Button type="submit" size="large" disabled={busy}>
            {item.gift.talkFirst ? "Ask to bring it" : share && many > 1 ? `I will bring ${many}` : "I will bring this"}
          </Button>
        </div>
        {busy ? (
          <p role="status" className="m-0" style={{ color: "var(--wr-soft)" }}>
            Saving it now.
          </p>
        ) : null}
      </form>
    </Card>
  );
}
