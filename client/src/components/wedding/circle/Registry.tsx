/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The circle as the couple sees it: the registry. How many gifts have
 * someone bringing them, what is still open, who brings what and with what
 * note, the "talk with us first" claims waiting for an answer, the offers
 * from the heart, and quick ways to release a claim, add one for someone
 * with no phone, or change a gift's settings.
 */

import { useState, type ReactNode } from "react";
import { Button, Card, Check, Chip, Empty, Field, Notice, Page, Progress, Segmented, Select, TextArea, cap } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { STAGE_COPY } from "@shared/wedding/copy";
import { ROLE_NAME } from "@shared/wedding/geometry";
import { leftToClaim } from "@shared/wedding/land";
import { LIMITS, ROLE_KIND, type ClaimView, type Household, type Item, type ItemRole, type Offer } from "@shared/wedding/types";
import BooksGifts, { FirstNightLine } from "./BooksGifts";
import { useCircleData } from "./data";
import { bringersLine, comingWords, dateBeside, dateWords, giftLists, isComing, offerState, placeLists, roundClock } from "./helpers";
import { DAY_PAGE, SHARE_LOC, isFirstNight } from "@shared/wedding/dayWords";
import ShareSheet from "../day/ShareSheet";
import { AskFirst, MiniBar, Plain, Stepper, useTry } from "./ui";
import { onePerPerson } from "@shared/wedding/claimants";

type Filter = "all" | "open" | "coming" | "mine" | "waiting" | "offers";

/** A plant of the first planting that is still closed to the circle. */
export const firstPlantingClosed = (i: Pick<Item, "role" | "when" | "gift">): boolean => ROLE_KIND[i.role] === "plant" && i.when === "day" && !i.gift.open;

export const OPEN_FIRST = { button: "Open the first planting to the circle" };

/** What the empty circle says when the design has plants nobody can choose yet. */
export const openFirstWords = (n: number): string =>
  `Nothing is open to bring yet, so a person who opens their link finds an empty list. ${n === 1 ? "The one planting of the first planting can be opened" : `All ${n} plantings of the first planting can be opened`} in one step, and you can close any of them again in the design.`;

const NEW_KINDS: ItemRole[] = ["work", "material", "tool", "animal", "feast", "music", "craft"];

export default function Registry({ id }: { id?: string }) {
  const { view, items, claims, spots, couple, w } = useCircleData();
  const { href } = useStage();
  const c = STAGE_COPY.circle;
  const [filter, setFilter] = useState<Filter>("all");
  // lane LOC: Share locations, offered again here
  const [sharing, setSharing] = useState(false);
  const households = view.circle.households;
  const offers = view.circle.offers;

  const gifts = items.filter((i) => i.gift.open);
  // the plants of the first planting that nobody can choose yet: a land design begins with all of them closed
  const firstClosed = items.filter((i) => firstPlantingClosed(i)).length;
  // no plant of the first planting is open (care visits or saplings may be): the one step that opens them is offered
  const noPlantOpen = !gifts.some((i) => ROLE_KIND[i.role] === "plant" && i.when === "day");
  const offerFirst = view.role === "partner" && noPlantOpen && firstClosed > 0;
  const opening = useTry();
  // a gift the couple closed after people chose it stays here, so those claims can still be answered
  const closedWithClaims = items.filter((i) => !i.gift.open && claims.some((cl) => cl.itemId === i.id));
  const shown = [...gifts, ...closedWithClaims];
  const comingList = gifts.filter((i) => isComing(i, claims));
  const openList = gifts.filter((i) => leftToClaim(i, claims) > 0);
  const waiting = claims.filter((cl) => cl.pending);
  const undecided = offers.filter((o) => offerState(o) === "waiting");

  const one = id ? items.find((i) => i.id === id) : undefined;
  if (id) {
    return (
      <Page eyebrow={`The circle · ${couple}`} title={one ? cap(one.label) : w.land ? "That one is not here" : "That gift is not here"}>
        {one ? (
          <GiftBlock item={one} households={households} spots={spots} startOpen />
        ) : (
          <Empty>{w.land ? "That one is no longer in the design." : "That gift is no longer in the design."}</Empty>
        )}
        <div className="wr-btnrow">
          <Button variant="outline" href={href("circle")}>
            {w.bring.back}
          </Button>
          {one ? (
            <Button variant="quiet" href={href("design")}>
              Change it in the design
            </Button>
          ) : null}
        </div>
      </Page>
    );
  }

  const mineList = gifts.filter((i) => claims.some((cl) => cl.itemId === i.id && cl.mine && !cl.pending));
  const pick = filter === "open" ? (i: Item) => openList.includes(i) : filter === "coming" ? (i: Item) => comingList.includes(i) : filter === "mine" ? (i: Item) => mineList.includes(i) : () => true;
  const groups = placeLists(shown.filter(pick), view.plan, claims);

  const showGifts = filter === "all" || filter === "open" || filter === "coming" || filter === "mine";
  const showWaiting = filter === "all" || filter === "waiting";
  const showOffers = filter === "all" || filter === "offers";

  return (
    <Page eyebrow={`The circle · ${couple}`} title="The circle" lead={comingList.length === 0 ? (w.land ? "Nobody is bringing anything yet" : "Nobody is bringing a gift yet") : `${comingList.length} of ${gifts.length} ${w.land ? "" : gifts.length === 1 ? "gift " : "gifts "}${comingList.length === 1 ? "has" : "have"} someone bringing ${comingList.length === 1 ? "it" : "them"}`} hand={c.hand} wide>
      <Progress label={`${w.land ? "Things" : "Gifts"} with someone bringing them`} value={comingList.length} max={Math.max(1, gifts.length)} valueText={`${comingList.length} of ${gifts.length}`} />
      {comingList.length > 0 ? (
        <div className="wr-btnrow" data-circle-share>
          <Button variant="outline" onClick={() => setSharing(true)}>
            {SHARE_LOC.title}
          </Button>
          <span className="self-center text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
            {DAY_PAGE.shareLead}
          </span>
        </div>
      ) : null}
      <ShareSheet open={sharing} onClose={() => setSharing(false)} />

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Show">
        <Chip onClick={() => setFilter("all")} pressed={filter === "all"} tone={filter === "all" ? "forest" : "plain"}>
          Everything
        </Chip>
        <Chip onClick={() => setFilter("open")} pressed={filter === "open"} tone={filter === "open" ? "forest" : "plain"}>
          Still open · {openList.length}
        </Chip>
        <Chip onClick={() => setFilter("coming")} pressed={filter === "coming"} tone={filter === "coming" ? "forest" : "plain"}>
          Coming · {comingList.length}
        </Chip>
        <Chip onClick={() => setFilter("mine")} pressed={filter === "mine"} tone={filter === "mine" ? "forest" : "plain"}>
          Mine · {mineList.length}
        </Chip>
        <Chip onClick={() => setFilter("waiting")} pressed={filter === "waiting"} tone={filter === "waiting" ? "forest" : "plain"}>
          Waiting for {w.voice.our} answer · {waiting.length}
        </Chip>
        <Chip onClick={() => setFilter("offers")} pressed={filter === "offers"} tone={filter === "offers" ? "forest" : "plain"}>
          Offers · {undecided.length}
        </Chip>
      </div>

      {filter === "all" ? <BooksGifts /> : null}

      {showWaiting && (waiting.length > 0 || filter === "waiting") ? (
        <section aria-labelledby="waiting-h" className="mt-8">
          <h2 id="waiting-h" className="m-0 mb-1 text-2xl font-medium">
            Waiting for {w.voice.our} answer
          </h2>
          <p className="m-0 mb-3" style={{ color: "var(--wr-soft)" }}>
            {w.land ? "These last a long time, so you wanted to talk first. Answer when you have talked." : "These are gifts that last a long time, so you wanted to talk first. Answer when you have talked."}
          </p>
          {waiting.length === 0 ? (
            <Empty>Nothing is waiting for you.</Empty>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {waiting.map((cl) => (
                <li key={cl.id}>
                  <PendingCard claim={cl} households={households} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {showOffers && (offers.length > 0 || filter === "offers") ? (
        <section aria-labelledby="offers-h" className="mt-8">
          <h2 id="offers-h" className="m-0 mb-3 text-2xl font-medium">
            Offers from the heart
          </h2>
          {offers.length === 0 ? (
            <Empty>{w.land ? "No offers yet. When someone offers something that is not on the list, it shows up here." : "No offers yet. When a guest offers something that is not on the list, it shows up here."}</Empty>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {[...offers].sort((a, b) => Number(offerState(a) !== "waiting") - Number(offerState(b) !== "waiting")).map((o) => (
                <li key={o.id}>
                  <OfferCard offer={o} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {showGifts ? (
        <section aria-labelledby="gifts-h" className="mt-8">
          <h2 id="gifts-h" className="m-0 mb-1 text-2xl font-medium">
            {`${w.land ? "What to bring" : "The gifts"}, by where they stand`}
          </h2>
          {offerFirst && groups.length > 0 ? (
            <Notice tone="ask" title={false} className="mt-3" data-open-first-notice>
              <p className="m-0">{openFirstWords(firstClosed)}</p>
              <div className="wr-btnrow !mt-2">
                <Button disabled={opening.busy} onClick={() => void opening.run({ step: "gifts.openFirst" })} data-open-first>
                  {OPEN_FIRST.button}
                </Button>
              </div>
            </Notice>
          ) : null}
          {groups.length === 0 ? (
            <div className="mt-3">
              <Empty
                action={
                  gifts.length === 0 && firstClosed > 0 ? (
                    <>
                      <Button disabled={opening.busy} onClick={() => void opening.run({ step: "gifts.openFirst" })} data-open-first>
                        {OPEN_FIRST.button}
                      </Button>
                      <Button variant="outline" href={href("design")}>
                        Open the design
                      </Button>
                    </>
                  ) : (
                    <Button href={href("design")}>Open the design</Button>
                  )
                }
              >
                {gifts.length === 0 && firstClosed > 0 ? openFirstWords(firstClosed)
                  : gifts.length === 0 ? "Nothing is open to bring yet. Open one in the design and it appears here." : filter === "open" ? "Everything has someone bringing it." : filter === "mine" ? "You are not bringing anything yet." : w.land ? "Nobody has chosen anything yet." : "Nobody has chosen a gift yet."}
              </Empty>
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              {groups.map((g) => (
                <FoldSection key={g.id} id={g.id} title={g.title} count={`${g.coming} of ${g.items.length}${w.land ? "" : g.items.length === 1 ? " gift" : " gifts"} coming`} startOpen={filter !== "all" || groups.length === 1}>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {g.items.map((it) => (
                      <li key={it.id}>
                        <GiftBlock item={it} households={households} spots={spots} />
                      </li>
                    ))}
                  </ul>
                </FoldSection>
              ))}
            </div>
          )}
          <div className="wr-btnrow">
            <Button variant="outline" href={href("design")}>
              Change the design
            </Button>
            <Button variant="outline" href={href("visiting")}>
              {w.visitingName}
            </Button>
          </div>
        </section>
      ) : null}

      <p className="mt-10 text-center" style={{ color: "var(--wr-soft)" }}>
        {w.land ? "Only trees, tools and helping hands are brought here." : "Nothing here is bought or sold. Only trees, tools and hands."}
      </p>
    </Page>
  );
}

/* ---------------- a place on the land that folds ---------------- */

/**
 * One place on the land, with how many of its gifts are coming written on
 * its heading. Its gifts are drawn only once it has been opened (and always
 * when there is no browser to open it), so a long list never costs a screen
 * for every card at once.
 */
function FoldSection({ id, title, count, startOpen, children }: { id: string; title: string; count: string; startOpen: boolean; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(startOpen);
  const [seen, setSeen] = useState(startOpen);
  // a filter turned on later opens the groups that hold a match, not only on the first draw
  const [was, setWas] = useState(startOpen);
  if (startOpen !== was) {
    setWas(startOpen);
    if (startOpen) {
      setIsOpen(true);
      setSeen(true);
    }
  }
  return (
    <details
      className="wr-card"
      open={isOpen}
      onToggle={(e) => {
        const now = (e.currentTarget as HTMLDetailsElement).open;
        setIsOpen(now);
        if (now) setSeen(true);
      }}
      data-place={id}
    >
      <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="m-0 text-lg font-semibold">{title}</h3>
        <span className="text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          {count}
        </span>
      </summary>
      <div className="mt-3">{seen || typeof document === "undefined" ? children : null}</div>
    </details>
  );
}

/* ---------------- one gift ---------------- */

function GiftBlock({ item, households, spots, startOpen }: { item: Item; households: Household[]; spots: Record<string, number>; startOpen?: boolean }) {
  const { view, claims, w } = useCircleData();
  const [open, setOpen] = useState(!!startOpen);
  const spot = spots[item.id];
  const here = claims.filter((cl) => cl.itemId === item.id);
  const live = here.filter((cl) => !cl.pending);
  const asked = here.filter((cl) => cl.pending);
  const left = leftToClaim(item, claims);
  const got = item.qty - left;
  const hhName = (hid?: string) => households.find((h) => h.id === hid)?.name;
  const wishedBy = households.filter((h) => h.wishItemId === item.id);
  const date = dateBeside(item.gift.date, view.day);
  return (
    <Card as="article" aria-labelledby={`gift-${item.id}`}>
      <div className="flex items-start justify-between gap-3">
        <p id={`gift-${item.id}`} className="m-0 text-[1.1rem] font-semibold leading-snug">
          {cap(item.label)}
          {spot !== undefined ? <span style={{ color: "var(--wr-soft)", fontWeight: 400 }}>{` · spot ${spot}`}</span> : null}
          {date ? <span style={{ color: "var(--wr-soft)", fontWeight: 400 }}>{` · ${date}`}</span> : null}
        </p>
        {!item.gift.open ? <Chip tone="gold">Closed</Chip> : item.gift.talkFirst ? <Chip tone="river">Talk first</Chip> : item.when === "later" ? <Chip tone="gold">{item.round?.trim() || "A later season"}</Chip> : null}
      </div>
      {item.qty > 1 ? (
        <div className="mt-2 flex flex-col gap-1">
          <MiniBar value={got} max={item.qty} />
          <p className="m-0 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
            {comingWords(item, claims)}.
            {live.length ? ` ${bringersLine(item, claims)}.` : ""}
            {item.row && live.length > 1 ? " Each gets their own stretch." : ""}
          </p>
        </div>
      ) : (
        <p className="m-0 mt-1 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          {live.length ? `${bringersLine(item, claims)}.` : asked.length ? "Waiting for your answer." : "Still open."}
        </p>
      )}

      {live.length > 0 ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
          {/* lane TRUST: one person, one entry: a person who brings two stretches is named once, with a way to release each stretch */}
          {onePerPerson(live).map((p) =>
            p.claims.length === 1 ? (
              <li key={p.claims[0].id} className="border-t pt-2" style={{ borderColor: "var(--wr-line)" }}>
                <ClaimLine claim={p.claims[0]} item={item} household={hhName(p.claims[0].householdId)} />
              </li>
            ) : (
              <li key={p.key} className="border-t pt-2" style={{ borderColor: "var(--wr-line)" }} data-one-person>
                <p className="m-0 font-medium">
                  {p.name ?? "Someone"}
                  <span style={{ fontWeight: 400, color: "var(--wr-soft)" }}>
                    {` brings ${p.qty}, in ${p.claims.length} stretches`}
                    {hhName(p.claims[0].householdId) ? `, for ${hhName(p.claims[0].householdId)}` : ""}
                  </span>
                </p>
                <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0 pl-3">
                  {p.claims.map((cl) => (
                    <li key={cl.id}>
                      <ClaimLine claim={cl} item={item} stretch />
                    </li>
                  ))}
                </ul>
              </li>
            ),
          )}
        </ul>
      ) : null}
      {asked.map((cl) => (
        <p key={cl.id} className="m-0 mt-2 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          {cl.name ?? "Someone"} asked to bring it. Waiting for your answer.
        </p>
      ))}
      {wishedBy.map((h) => {
        const said = here.some((cl) => cl.householdId === h.id);
        const other = claims.some((cl) => cl.householdId === h.id && cl.itemId !== item.id);
        return (
          <p key={h.id} className="m-0 mt-2 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
            Wished for {h.name}. {h.openedAt ? `They opened their invitation on ${dateWords(h.openedAt.slice(0, 10), { year: false })}.` : "They have not opened their invitation yet."}{" "}
            {said ? "They said yes." : other ? "They chose something else." : "No answer yet."}
          </p>
        );
      })}

      {isFirstNight(item) ? <FirstNightLine className="mt-3" /> : null}

      <div className="wr-btnrow" style={{ marginTop: 12 }}>
        <Button variant="outline" aria-expanded={open} aria-label={`${open ? "Close" : w.land ? "Change this one" : "Change this gift"}: ${item.label}`} onClick={() => setOpen((o) => !o)}>
          {open ? "Close" : w.land ? "Change this one" : "Change this gift"}
        </Button>
      </div>
      {open ? (
        <div className="mt-3 flex flex-col gap-6 border-t pt-4" style={{ borderColor: "var(--wr-line)" }}>
          {left > 0 && item.gift.open ? <AddClaim item={item} left={left} households={households} /> : null}
          <QuickEdit item={item} />
        </div>
      ) : null}
    </Card>
  );
}

function ClaimLine({ claim, item, household, stretch = false }: { claim: ClaimView; item: Item; household?: string; stretch?: boolean }) {
  const { run, busy, why } = useTry();
  // lane TRUST: one stretch of a person already named above says only its size
  const releaseWhat = stretch ? `this stretch of ${claim.qty}` : claim.name ? `${claim.name}'s choice` : "this choice";
  return (
    <div>
      <p className="m-0 font-medium">
        {stretch ? `A stretch of ${claim.qty}` : (claim.name ?? "Someone")}
        <span style={{ fontWeight: 400, color: "var(--wr-soft)" }}>
          {stretch ? "" : item.qty > 1 ? ` brings ${claim.qty}` : " brings it"}
          {household ? `, for ${household}` : ""}
          {claim.byCouple ? ", entered by you" : ""}
        </span>
      </p>
      {claim.note ? (
        <p className="m-0 mt-1" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.3rem", lineHeight: 1.2, color: "var(--wr-river-deep)" }}>
          <Plain>{claim.note}</Plain>
        </p>
      ) : null}
      {claim.email ? (
        <p className="m-0 mt-1 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          Email: <span style={{ overflowWrap: "anywhere" }}>{claim.email}</span>
        </p>
      ) : null}
      {!claim.householdId && !claim.byCouple ? <EmailControl claim={claim} /> : null}
      {why ? (
        <div className="mt-2">
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        </div>
      ) : null}
      <div className="wr-btnrow" style={{ marginTop: 8 }}>
        <AskFirst
          label={`Release ${releaseWhat}`}
          yes="Yes, release it"
          question={`Release ${stretch && claim.name ? `${claim.name}'s stretch of ${claim.qty}` : releaseWhat} of ${item.label}? ${item.qty > 1 ? `Their ${claim.qty} go` : "It goes"} back to open. They are not told, so you may want to tell them yourself.`}
          disabled={busy}
          onYes={async () => {
            await run({ step: "claim.release", id: claim.id });
          }}
        />
      </div>
    </div>
  );
}

/** The couple set or correct the email a friend can use to find their choice again on another phone. Only the couple see it. */
function EmailControl({ claim }: { claim: ClaimView }) {
  const { run, busy, why } = useTry();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(claim.email ?? "");
  const [saved, setSaved] = useState(false);
  const who = claim.name ?? "this friend";
  if (!open) {
    return (
      <div className="wr-btnrow" style={{ marginTop: 6 }}>
        <Button variant="quiet" aria-label={`Set the email for ${who}`} onClick={() => setOpen(true)}>
          {claim.email ? "Change their email" : "Set their email"}
        </Button>
      </div>
    );
  }
  return (
    <form
      className="mt-2 flex flex-col gap-3"
      noValidate
      aria-label={`Email for ${who}`}
      onSubmit={(e) => {
        e.preventDefault();
        void run({ step: "claim.email", id: claim.id, email: email.trim() ? email.trim() : null }).then((r) => {
          if (r) {
            setSaved(true);
            setOpen(false);
          }
        });
      }}
    >
      <Field label={`Email for ${who}`} type="email" value={email} autoComplete="off" hint="So they can find their choice again on another phone or computer. Leave it empty to clear it." onChange={(e) => { setEmail(e.target.value); setSaved(false); }} />
      {why ? (
        <Notice tone="care" title={false}>
          {why}
        </Notice>
      ) : null}
      <div className="wr-btnrow" style={{ marginTop: 0 }}>
        <Button type="submit" disabled={busy}>
          Save the email
        </Button>
        <Button variant="quiet" onClick={() => setOpen(false)}>
          Not now
        </Button>
        {saved ? <span role="status" style={{ color: "var(--wr-forest)" }}>Saved.</span> : null}
      </div>
    </form>
  );
}

/* ---------------- waiting for an answer ---------------- */

function PendingCard({ claim, households }: { claim: ClaimView; households: Household[] }) {
  const { byId, w } = useCircleData();
  const { run, busy, why } = useTry();
  const item = byId.get(claim.itemId);
  const hh = households.find((h) => h.id === claim.householdId);
  return (
    <Card tone="gold" as="article" aria-labelledby={`pend-${claim.id}`}>
      <h3 id={`pend-${claim.id}`} className="m-0 text-lg font-semibold">
        {item ? cap(item.label) : w.land ? "Something" : "A gift"}
      </h3>
      <p className="m-0 mt-1">
        {claim.name ?? "Someone"}
        {hh ? ` (${hh.name})` : ""} asked to bring {item && item.qty > 1 ? claim.qty : "it"}. Talk with them first.
      </p>
      {claim.note ? (
        <p className="m-0 mt-2" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.35rem", lineHeight: 1.2 }}>
          <Plain>{claim.note}</Plain>
        </p>
      ) : null}
      {claim.email ? (
        <p className="m-0 mt-1 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          Email: <span style={{ overflowWrap: "anywhere" }}>{claim.email}</span>
        </p>
      ) : null}
      {why ? (
        <div className="mt-2">
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        </div>
      ) : null}
      <div className="wr-btnrow">
        <Button disabled={busy} onClick={() => void run({ step: "claim.confirm", id: claim.id, yes: true })}>
          Yes, with thanks
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void run({ step: "claim.confirm", id: claim.id, yes: false })}>
          Not this year
        </Button>
      </div>
    </Card>
  );
}

/* ---------------- offers ---------------- */

function OfferCard({ offer }: { offer: Offer }) {
  const { byId } = useCircleData();
  const { run, busy, why } = useTry();
  const [placing, setPlacing] = useState(false);
  const state = offerState(offer);
  const placed = offer.placedItemId ? byId.get(offer.placedItemId) : undefined;
  return (
    <Card tone={state === "waiting" ? "gold" : "plain"} as="article" aria-label={`Offer from ${offer.name}`}>
      <p className="wr-eyebrow" style={{ margin: 0 }}>
        An offer from the heart
      </p>
      <p className="m-0 mt-1" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.55rem", lineHeight: 1.2 }}>
        {offer.name}: <Plain>{offer.text}</Plain>
      </p>
      {state === "placed" ? (
        <p className="m-0 mt-2" style={{ color: "var(--wr-soft)" }}>
          Placed on the map{placed ? `: ${placed.label}` : ""}.
        </p>
      ) : null}
      {state === "declined" ? (
        <p className="m-0 mt-2" style={{ color: "var(--wr-soft)" }}>
          You thanked them and kept it for another time.
        </p>
      ) : null}
      {why ? (
        <div className="mt-2">
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        </div>
      ) : null}
      {state === "waiting" ? (
        <>
          {!placing ? (
            <div className="wr-btnrow">
              <Button disabled={busy} onClick={() => setPlacing(true)}>
                Place it on the map
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => void run({ step: "offer.decline", id: offer.id })}>
                Thank them, not now
              </Button>
            </div>
          ) : (
            <PlaceOffer offer={offer} onDone={() => setPlacing(false)} />
          )}
        </>
      ) : null}
    </Card>
  );
}

function PlaceOffer({ offer, onDone }: { offer: Offer; onDone: () => void }) {
  const { view, items, claims, spots, w } = useCircleData();
  const { run, busy, why } = useTry();
  const [how, setHow] = useState<"existing" | "new">("existing");
  const [itemId, setItemId] = useState("");
  const [label, setLabel] = useState("");
  const [role, setRole] = useState<ItemRole>("craft");
  const [empty, setEmpty] = useState(false);
  const groups = giftLists(items.filter((i) => i.gift.open), w, roundClock(view))
    .map((g) => ({ ...g, items: g.items.filter((i) => leftToClaim(i, claims) > 0) }))
    .filter((g) => g.items.length > 0);

  const place = async () => {
    if (how === "existing") {
      if (!itemId) return setEmpty(true);
      const r = await run({ step: "offer.place", id: offer.id, itemId });
      if (r) onDone();
      return;
    }
    if (!label.trim()) return setEmpty(true);
    const made = await run({
      step: "item.add",
      item: { role, label: label.trim(), qty: 1, when: "day", gift: { open: true, ...(role === "animal" ? { talkFirst: true } : {}) } },
    });
    if (!made?.id) return;
    const r = await run({ step: "offer.place", id: offer.id, itemId: made.id });
    if (r) onDone();
  };

  return (
    <form
      className="mt-3 flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void place();
      }}
    >
      <Segmented
        label="Where does it go?"
        value={how}
        onChange={(v) => {
          setHow(v);
          setEmpty(false);
        }}
        options={[
          { value: "existing", label: w.land ? "With something on the list" : "With a gift on the list" },
          { value: "new", label: w.land ? "As something new" : "As a new gift" },
        ]}
      />
      {how === "existing" ? (
        <Select label={w.land ? "Which one" : "Which gift"} value={itemId} onChange={(e) => setItemId(e.target.value)} error={empty && !itemId ? (w.land ? "Choose one." : "Choose a gift.") : undefined}>
          <option value="">{w.land ? "Choose one" : "Choose a gift"}</option>
          {groups.map((g) => (
            <optgroup key={g.key} label={g.label}>
              {g.items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                  {spots[i.id] !== undefined ? ` (spot ${spots[i.id]})` : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      ) : (
        <>
          <Field label="What to call it" hint={`For example: a walnut seedling from ${offer.name}'s father's tree.`} value={label} maxLength={LIMITS.label} onChange={(e) => setLabel(e.target.value)} error={empty && !label.trim() ? "Give it a name." : undefined} />
          <Select label={w.land ? "What kind of thing is it" : "What kind of gift is it"} value={role} onChange={(e) => setRole(e.target.value as ItemRole)} options={NEW_KINDS.map((k) => ({ value: k, label: ROLE_NAME[k] }))} />
        </>
      )}
      {why ? (
        <Notice tone="care" title={false}>
          {why}
        </Notice>
      ) : null}
      <div className="wr-btnrow" style={{ marginTop: 0 }}>
        <Button type="submit" disabled={busy}>
          Place it
        </Button>
        <Button variant="quiet" onClick={onDone}>
          Not yet
        </Button>
      </div>
    </form>
  );
}

/* ---------------- changing one gift ---------------- */

function AddClaim({ item, left, households }: { item: Item; left: number; households: Household[] }) {
  const { run, busy, why } = useTry();
  const [name, setName] = useState("");
  const [qty, setQty] = useState(1);
  const [hh, setHh] = useState("");
  const [empty, setEmpty] = useState(false);
  const [done, setDone] = useState(false);
  const many = Math.min(qty, left);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      aria-label={`Add someone who is bringing ${item.label}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setEmpty(true);
        setEmpty(false);
        void run({ step: "claim.add", itemId: item.id, qty: many, name: name.trim(), ...(hh ? { forHouseholdId: hh } : {}) }).then((r) => {
          if (r) {
            setName("");
            setQty(1);
            setDone(true);
          }
        });
      }}
    >
      <p className="m-0 text-base font-semibold">Add someone with no phone who is bringing this</p>
      <Field label="Their name" value={name} maxLength={LIMITS.name} onChange={(e) => { setName(e.target.value); setDone(false); }} error={empty && !name.trim() ? "Add their name." : undefined} />
      {item.qty > 1 && left > 1 ? <Stepper label="How many they bring" value={many} max={left} onChange={setQty} /> : null}
      {households.length > 0 ? (
        <Select label="For which household (optional)" value={hh} onChange={(e) => setHh(e.target.value)}>
          <option value="">Not for a household</option>
          {households.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </Select>
      ) : null}
      {why ? (
        <Notice tone="care" title={false}>
          {why}
        </Notice>
      ) : null}
      <div className="wr-btnrow" style={{ marginTop: 0 }}>
        <Button type="submit" disabled={busy}>
          Add what they bring
        </Button>
        {done ? <span role="status" style={{ color: "var(--wr-forest)" }}>Added.</span> : null}
      </div>
    </form>
  );
}

function QuickEdit({ item }: { item: Item }) {
  const { w } = useCircleData();
  const { run, busy, why } = useTry();
  const [open, setOpen] = useState(item.gift.open);
  const [talk, setTalk] = useState(!!item.gift.talkFirst);
  const [find, setFind] = useState(item.gift.findIt ?? "");
  const [date, setDate] = useState(item.gift.date ?? "");
  const [saved, setSaved] = useState(false);
  const touch = () => setSaved(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      aria-label={`Change ${item.label}`}
      onSubmit={(e) => {
        e.preventDefault();
        void run({
          step: "item.update",
          id: item.id,
          patch: { gift: { open, talkFirst: talk, findIt: find.trim(), date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null } },
        }).then((r) => r && setSaved(true));
      }}
    >
      <p className="m-0 text-base font-semibold">{w.land ? "Change this one" : "Change this gift"}</p>
      <Check label={w.land ? "Open for people to choose" : "Open for guests to choose"} checked={open} onChange={(e) => { setOpen(e.target.checked); touch(); }} />
      <Check label={w.bring.talkFirst} hint="A choice waits for your answer. Use it for hens, goats or bees, and anything that lasts for years." checked={talk} onChange={(e) => { setTalk(e.target.checked); touch(); }} />
      <TextArea
        label={`Where ${w.voice.we} suggest finding it`}
        hint="Plain words. A web address in here becomes a link."
        rows={2}
        value={find}
        maxLength={LIMITS.findIt}
        onChange={(e) => { setFind(e.target.value); touch(); }}
      />
      <Field label={w.land ? "The date, for a work party or a meal" : "The date, for a work party or the feast"} type="date" value={date} onChange={(e) => { setDate(e.target.value); touch(); }} hint={w.land ? "Leave it empty if it has no set day." : "Leave it empty for a gift with no set day."} />
      {why ? (
        <Notice tone="care" title={false}>
          {why}
        </Notice>
      ) : null}
      <div className="wr-btnrow" style={{ marginTop: 0 }}>
        <Button type="submit" disabled={busy}>
          Save
        </Button>
        {saved ? <span role="status" style={{ color: "var(--wr-forest)" }}>Saved.</span> : null}
      </div>
      <p className="m-0 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
        To move it, resize it or change what it is, use the design.
      </p>
    </form>
  );
}
