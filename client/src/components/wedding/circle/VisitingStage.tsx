/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The visiting: the couple builds their circle one household at a time.
 * Three numbers at the top and who is coming under them, then the households,
 * each with its answer, its praise and what it is doing. One household opens
 * on a page of its own: its name, the praise that opens its invitation, a
 * quiet wish, whether it is coming, and its own private link.
 * The open guest link for a group chat sits at the foot of the list.
 * Partners only.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, ButtonRow, Card, Chip, Check, Empty, Field, Hand, Notice, Page, Select, Stat, TextArea } from "@/components/wedding/kit";
import { focusTitle, useStage } from "@/components/wedding/nav";
import { linkFor, useWedding } from "@/components/wedding/store";
import { dayWords, visitingNotice } from "@shared/wedding/dayWords";
import { landNoon } from "@shared/wedding/year";
import { leftToClaim, spotNumbers } from "@shared/wedding/land";

import { LIMITS, type Household } from "@shared/wedding/types";
import { giftLists, householdStatus, roundClock, visitingCounts, wishable } from "./helpers";
import { AskFirst, LinkActions, Plain, useTry } from "./ui";
import { ComingBeside, ComingSum, HouseholdReply } from "./Coming";
import { WhatTheyWillSee } from "./WhatTheyWillSee";

export default function VisitingStage() {
  const { view } = useWedding();
  const { id, href, go } = useStage();
  const w = dayWords(view.plan);
  const c = w.visiting;
  const { households, claims } = view.circle;
  const counts = visitingCounts(households, claims);
  const [saved, setSaved] = useState<{ id: string; name: string; isNew: boolean } | null>(null);
  const editing = id === "new" ? "new" : households.find((h) => h.id === id);
  // lane TRUST: before a wedding asks in its first household, it sees what every household will see
  const [reviewed, setReviewed] = useState(false);
  const firstDoor = view.plan.kind !== "land" && households.length === 0 && !reviewed;

  if (view.role !== "partner") {
    return (
      <Page title={c.title} lead={c.notForYou}>
        <Button href={href("invitation")}>Your invitation</Button>
      </Page>
    );
  }

  if (editing) {
    const household = editing === "new" ? undefined : editing;
    // the look ahead and the blank form share one address, so each is a page of its own here: going on opens the form at its top, with the focus on its name
    const seeFirst = !household && firstDoor;
    return (
      <OneHousehold key={household?.id ?? (seeFirst ? "see" : "new")} title={household?.name ?? "Add a household"} eyebrow={c.title} onClose={() => go("visiting")}>
        {seeFirst ? (
          <WhatTheyWillSee
            goLabel="Go on to the first household"
            go={() => {
              setReviewed(true);
              window.scrollTo({ top: 0, left: 0, behavior: "instant" });
            }}
            back={() => go("visiting")}
          />
        ) : (
          <HouseholdEditor
            household={household}
            onSaved={(hid, name, isNew) => {
              // back to the list, with the household that was just saved lit and its link beside it
              setSaved({ id: hid, name, isNew });
              go("visiting");
            }}
            onClose={() => go("visiting")}
            onNext={() => {
              setSaved(null);
              go("visiting", "new");
            }}
          />
        )}
      </OneHousehold>
    );
  }

  return (
    <Page title={c.title} lead={c.lead} hand={c.hand} eyebrow={w.host}>
      <section aria-label="How the visiting is going" className="grid grid-cols-3 gap-2">
        <Card className="!px-2 !py-3 sm:!px-3">
          <Stat label="Households" value={counts.households} />
        </Card>
        <Card className="!px-2 !py-3 sm:!px-3">
          <Stat label="Opened" value={counts.opened} hint="their invitation" />
        </Card>
        <Card className="!px-2 !py-3 sm:!px-3">
          <Stat label="Bringing" value={counts.bringing} hint={w.land ? "something" : "a gift"} />
        </Card>
        <ComingSum className="col-span-3 !px-2 !py-3 sm:!px-3" />
      </section>

      {id ? (
        <div className="mt-6">
          <Notice tone="ask" title={false}>
            We could not find that household. They may have been removed.
          </Notice>
        </div>
      ) : null}
      <HouseholdList saved={saved} onAdd={() => { setSaved(null); go("visiting", "new"); }} onOpen={(hid) => { setSaved(null); go("visiting", hid); }} />

      <GuestLinkBox />
    </Page>
  );
}

/**
 * One household, on a page of its own: the way back, then the form, with
 * nothing of the list above it. Arriving puts the focus on its name, so the
 * tap that opened it never looks like the list loading again. The page is
 * already at its top by then, so the focus moves nothing.
 */
function OneHousehold({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode }) {
  const back = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h1 = back.current?.closest(".wr-page")?.querySelector<HTMLElement>("h1");
    if (h1) focusTitle(h1);
  }, []);
  return (
    <Page title={title} eyebrow={eyebrow}>
      <div ref={back} className="-ml-2.5 mb-4">
        <Button variant="quiet" onClick={onClose}>
          Back to all households
        </Button>
      </div>
      {children}
    </Page>
  );
}

/* ---------------- the list ---------------- */

function HouseholdList({ saved, onAdd, onOpen }: { saved: { id: string; name: string; isNew: boolean } | null; onAdd: () => void; onOpen: (id: string) => void }) {
  const { view } = useWedding();
  const { households, claims } = view.circle;
  const items = view.plan.items;
  // how long is left until the day, and a gentle note for a house not yet visited
  // lane TRUST: counted on the land's own clock
  const now = landNoon(view.clock);
  const notice = (h: Household) => visitingNotice(view.plan, view.day.date, !!h.openedAt, now);
  // the weeks are the same for every house, so they are said once, over the list
  const weeks = visitingNotice(view.plan, view.day.date, true, now)?.weeks;
  return (
    <section className="mt-8" aria-labelledby="hh-list">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="hh-list" className="m-0 text-2xl font-medium">
          Your households
        </h2>
        <Button onClick={onAdd}>Add a household</Button>
      </div>
      <p className="wr-hint" style={{ margin: "6px 0 14px" }}>
        Best of all, knock on each door and show them in person. The link is for after.
      </p>
      {weeks && households.length > 0 ? (
        <p className="m-0 mb-3 font-semibold" data-weeks>
          {weeks}
        </p>
      ) : null}
      {saved ? (
        <div className="mb-3">
          <Notice tone="good" title={false}>
            {saved.isNew ? `You added ${saved.name} to your circle. Their link is on their card below.` : `Your words about ${saved.name} are saved.`}
          </Notice>
        </div>
      ) : null}
      {households.length === 0 ? (
        <Empty action={<Button onClick={onAdd}>Add the first household</Button>}>No households yet. Start with the first door you will knock on.</Empty>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {households.map((h) => {
            const st = householdStatus(h, claims, items);
            const wish = h.wishItemId ? items.find((i) => i.id === h.wishItemId) : undefined;
            // a wish this house is already bringing is no longer a hope
            const wishKept = !!wish && claims.some((cl) => cl.householdId === h.id && cl.itemId === wish.id && !cl.pending);
            return (
              <li key={h.id}>
                <Card as="article" tone={st.tone === "bringing" ? "selected" : "plain"} aria-labelledby={`h-${h.id}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 id={`h-${h.id}`} className="m-0 text-xl font-semibold">
                      {h.name}
                    </h3>
                    <Chip tone={st.tone === "bringing" ? "forest" : st.tone === "open" ? "river" : "plain"}>{st.tone === "bringing" ? "Bringing" : st.tone === "open" ? "Opened" : "Not yet opened"}</Chip>
                  </div>
                  <ComingBeside household={h} />
                  <p className="wr-hand line-clamp-2" style={{ margin: "4px 0 0", fontSize: "1.25rem" }} data-praise>
                    <Plain>{h.praise}</Plain>
                  </p>
                  {st.tone === "bringing" ? (
                    <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
                      {st.words}
                    </p>
                  ) : null}
                  {notice(h)?.note ? (
                    <p className="m-0 mt-1 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
                      {notice(h)?.note}
                    </p>
                  ) : null}
                  {wish && !wishKept ? (
                    <p className="m-0 mt-1 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
                      Quietly hoping for {wish.label}.
                    </p>
                  ) : null}
                  <ButtonRow>
                    <Button variant="outline" onClick={() => onOpen(h.id)} aria-label={`Praise, wish and link for ${h.name}`}>
                      Praise, wish and link
                    </Button>
                  </ButtonRow>
                  {saved?.id === h.id && saved.isNew ? <HouseholdLink household={h} /> : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ---------------- one household ---------------- */

function HouseholdEditor({
  household,
  onSaved,
  onClose,
  onNext,
}: {
  household?: Household;
  onSaved: (id: string, name: string, isNew: boolean) => void;
  onClose: () => void;
  onNext: () => void;
}) {
  const { view } = useWedding();
  const w = dayWords(view.plan);
  const { run, busy, why } = useTry();
  const [name, setName] = useState(household?.name ?? "");
  const [praise, setPraise] = useState(household?.praise ?? "");
  const [wish, setWish] = useState(household?.wishItemId ?? "");
  const [empty, setEmpty] = useState(false);
  const spots = spotNumbers(view.plan, view.day);
  const claims = view.circle.claims;
  // a wish is a single tree or a gift made by hand, never a row of a fence and never a building: a few to choose from, in groups
  const groups = giftLists(view.plan.items.filter((i) => (wishable(i) && leftToClaim(i, claims) > 0) || i.id === household?.wishItemId), w, roundClock(view))
    .map((g) => ({ ...g, items: g.items.slice(0, 14) }))
    .filter((g) => g.items.length > 0);

  const save = async () => {
    if (!name.trim() || !praise.trim()) {
      setEmpty(true);
      return;
    }
    setEmpty(false);
    if (household) {
      const r = await run({ step: "household.update", id: household.id, name: name.trim(), praise: praise.trim(), wishItemId: wish || null });
      if (r) onSaved(household.id, name.trim(), false);
    } else {
      const r = await run({ step: "household.add", name: name.trim(), praise: praise.trim(), ...(wish ? { wishItemId: wish } : {}) });
      if (r?.id) onSaved(r.id, name.trim(), true);
    }
  };

  return (
    <>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
      >
        <Field
          label="Household"
          hint="The name on their invitation, such as The Lindqvist family or Grandma Rosa."
          value={name}
          maxLength={LIMITS.name}
          onChange={(e) => setName(e.target.value)}
          error={empty && !name.trim() ? "Write who this is for." : undefined}
          autoComplete="off"
        />
        <TextArea
          label={`What ${w.voice.we} admire in what you grow, make or tend`}
          hint={`This opens their invitation, in your words, so write it to them. Name a real thing: a tree, a loaf, the way you are greeted. ${praise.length} of ${LIMITS.praise}.`}
          value={praise}
          rows={5}
          maxLength={LIMITS.praise}
          onChange={(e) => setPraise(e.target.value)}
          error={empty && !praise.trim() ? "Write what you admire. It is the first thing they read." : undefined}
        />
        <Hand>{w.land ? "In the books, this praise is what moves each family to choose what to bring." : "In the books, this praise is what moves each family to choose its gift."}</Hand>
        <Select
          label={w.land ? `Something ${w.voice.we} quietly hope for (optional)` : "A gift we quietly hope for (optional)"}
          hint="They will see it as a wish. They can still bring anything."
          value={wish}
          onChange={(e) => setWish(e.target.value)}
        >
          <option value="">No wish</option>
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

        {why ? (
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        ) : null}
        <div className="wr-btnrow" style={{ marginTop: 0 }}>
          <Button type="submit" size="large" disabled={busy}>
            {household ? "Save changes" : "Save this household"}
          </Button>
        </div>
      </form>

      {household ? (
        <>
          <HouseholdReply household={household} />
          <HouseholdLink household={household} />
          <div className="wr-btnrow">
            <Button onClick={onNext}>On to the next door</Button>
            <AskFirst
              label="Remove this household"
              yes="Yes, remove them"
              question={`Remove ${household.name}? Their link stops working, and ${w.land ? "anything" : "any gift"} they are bringing goes back to open.`}
              disabled={busy}
              onYes={async () => {
                const r = await run({ step: "household.remove", id: household.id });
                if (r) onClose();
              }}
            />
          </div>
        </>
      ) : null}
    </>
  );
}

/* ---------------- a household's private link ---------------- */

function HouseholdLink({ household }: { household: Household }) {
  const { view, links, sample } = useWedding();
  const { run, busy, why } = useTry();
  const [url, setUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const l = await links();
    const key = l?.households[household.id];
    setUrl(key ? linkFor(key) : sample ? linkFor("sample-household-link") : null);
    setLoaded(true);
  }, [links, household.id, sample]);
  useEffect(() => {
    void load();
  }, [load]);

  const w = dayWords(view.plan);
  const couple = w.host;
  return (
    <Card as="section" className="mt-6" aria-labelledby={`link-${household.id}`}>
      <p id={`link-${household.id}`} className="wr-eyebrow" style={{ margin: 0 }}>
        Their own private link
      </p>
      {url ? (
        <p className="m-0 mt-2 rounded-md border px-3 py-2 text-[0.95rem]" style={{ borderColor: "var(--wr-line)", background: "#fff", overflowWrap: "anywhere", fontFamily: "var(--wr-mono)" }}>
          {url}
        </p>
      ) : (
        <p className="m-0 mt-2">{loaded ? "The link did not load. Try opening this page again." : "Getting their link."}</p>
      )}
      {sample ? (
        <p className="wr-hint" style={{ marginTop: 6 }}>
          This is the sample wedding, so this link goes nowhere. In a real wedding every household gets a link that works.
        </p>
      ) : null}
      {url ? <LinkActions url={url} label="link" shareTitle={w.visiting.shareTitle(couple)} shareText={`${household.name}, ${w.voice.we} wrote this invitation for you.`} /> : null}
      <p className="m-0 mt-2" style={{ color: "var(--wr-soft)" }}>
        Best of all, knock on their door and show them.
      </p>
      {why ? (
        <div className="mt-2">
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        </div>
      ) : null}
      <div className="wr-btnrow">
        <AskFirst
          label="Replace this link"
          yes="Yes, replace it"
          question="The old link stops working at once. Send them the new one."
          disabled={busy}
          onYes={async () => {
            const r = await run({ step: "link.rotate", kind: "household", id: household.id });
            if (r) await load();
          }}
        />
      </div>
    </Card>
  );
}

/* ---------------- the open guest link ---------------- */

/** The open guest link's words: the box says what ticking it does, and closing the link asks first. */
export const GUEST_LINK = {
  turnOn: "Make an open guest link",
  keepOn: "Keep the open guest link open",
  offHint: "Untick this to close the link. I will ask first.",
  closeAsk: "Closing it closes this link for good: anyone who has it can no longer open it. If you make one again later, it will be a new link, and you will need to send that one.",
  closeYes: "Close the link for good",
  closeNo: "Keep it open",
};

function GuestLinkBox() {
  const { view, links, sample } = useWedding();
  const { run, busy, why } = useTry();
  const on = !!view.couple?.hasGuestLink;
  const [url, setUrl] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let live = true;
    if (!on) {
      setUrl(null);
      return;
    }
    void links().then((l) => {
      if (!live) return;
      setUrl(l?.guest ? linkFor(l.guest) : sample ? linkFor("sample-guest-link") : null);
    });
    return () => {
      live = false;
    };
  }, [on, links, sample]);

  const w = dayWords(view.plan);
  const couple = w.host;
  return (
    <Card as="section" className="mt-10" aria-labelledby="guest-link">
      <h2 id="guest-link" className="m-0 text-xl font-semibold">
        One link for a group chat
      </h2>
      <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
        {`An open link lets anyone who has it see the land and choose ${w.land ? "something to bring" : "a gift"}, with no praise and no wish of their own, and it asks nobody whether they are coming. Households are warmer. Use this one when a chat is easier.`}
      </p>
      <div className="mt-3">
        <Check
          label={w.land ? (on ? "Keep the open link open" : "Make an open link") : on ? GUEST_LINK.keepOn : GUEST_LINK.turnOn}
          hint={on ? GUEST_LINK.offHint : undefined}
          checked={on && !closing}
          disabled={busy}
          onChange={(e) => {
            // closing the link closes it for good, so that asks first
            if (e.target.checked) {
              setClosing(false);
              void run({ step: "guestLink.set", on: true });
            } else setClosing(true);
          }}
        />
      </div>
      {on && closing ? (
        <div className="mt-2" data-guest-link-closing>
          <Notice tone="care" title={false}>
            <p className="m-0">{GUEST_LINK.closeAsk}</p>
            <ButtonRow className="mt-2">
              <Button
                disabled={busy}
                onClick={async () => {
                  await run({ step: "guestLink.set", on: false });
                  setClosing(false);
                }}
              >
                {GUEST_LINK.closeYes}
              </Button>
              <Button variant="quiet" onClick={() => setClosing(false)}>
                {GUEST_LINK.closeNo}
              </Button>
            </ButtonRow>
          </Notice>
        </div>
      ) : null}
      {on && url ? (
        <>
          <p className="m-0 mt-2 rounded-md border px-3 py-2 text-[0.95rem]" style={{ borderColor: "var(--wr-line)", background: "#fff", overflowWrap: "anywhere", fontFamily: "var(--wr-mono)" }}>
            {url}
          </p>
          {sample ? (
            <p className="wr-hint" style={{ marginTop: 6 }}>
              This is the sample wedding, so this link goes nowhere.
            </p>
          ) : null}
          <LinkActions url={url} label="guest link" shareTitle={w.visiting.guestShareTitle} shareText={w.visiting.guestShareText} />
        </>
      ) : null}
      {!on ? <Plain className="mt-2 block" style={{ color: "var(--wr-soft)" }}>{"With the link off, nobody can open it. Turning it off stops the old link at once."}</Plain> : null}
      {why ? (
        <div className="mt-2">
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        </div>
      ) : null}
    </Card>
  );
}
