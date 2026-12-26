/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "settings" stage, for the couple only: who speaks from the mound and
 * who crowns whom, whether guests see each other's first names, the day your
 * family gathers each year, the eight holidays, your email for signing back
 * in, every link with Copy and Replace, a download of everything, the
 * privacy note, and the way to delete the wedding. Deleting waits three days
 * once your beloved has joined, so they can save a copy first.
 * A land design shows only what applies to it: the call for a planting day,
 * who the land is for, its links (mine, the one to invite a co-designer, the
 * one for other eyes), the email, the download and the delete. A design begun
 * alone also has a page for who it hopes to meet. Every design says in its
 * share card that a shared design can be reported, and how that is handled.
 */

import { useEffect, useMemo, useState } from "react";
import { Button, ButtonRow, Card, Check, Field, Notice, Page, Segmented, Select, TextArea } from "@/components/wedding/kit";
import { RestDayCard } from "@/components/wedding/today/RestDayField";
import PlantingDayCall from "@/components/wedding/circle/PlantingDayCall";
import { LinkBox, SAMPLE_LINKS_NOTE } from "@/components/wedding/journey/parts";
import { forgetDesign, touchDesign } from "@/components/wedding/journey/linkMemory";
import { useStage } from "@/components/wedding/nav";
import { ForWhom } from "@/components/wedding/ring/KinSection";
import { WhoIHopeToMeet } from "@/components/wedding/ring/WhoIHopeToMeet";
import { LandLoveStory } from "@/components/wedding/love/LandLoveStory";
import SettlementCard from "@/components/wedding/settlement/SettlementCard";
import { TakenOut } from "@/components/wedding/settlement/TakenOut";
import { linkFor, useWedding } from "@/components/wedding/store";
import { LAND_COPY, NEW_WAY, PRIVACY_NOTE, SETTINGS_MORE, STAGE_COPY, TAKEN_DOWN, TAKEN_DOWN_BEFORE } from "@shared/wedding/copy";
import { cleanText, COMMONS_LIMITS, leaks, publicCopy } from "@shared/wedding/commons";
import { stagesFor } from "@shared/wedding/stages";
import { crownLine, who, unwed } from "@shared/wedding/terms";
import type { Links, Seat } from "@shared/wedding/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const PHRASE = "delete everything";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pad = (n: number) => String(n).padStart(2, "0");

type Kind = "me" | "invite" | "elder" | "guest";

const SHARE_LISTS = {
  land: {
    public: ["The shape and size of your land, and its property line", "Every plant and place on your map, with its label", "The climate, hardiness zone and ecoregion name", "The title, the few words and the signature you choose"],
    private: ["Your names, unless you sign with one", "Your notes, and what other eyes suggested", "Your email and every link", "Where exactly your land is: the pin is never shared"],
  },
  wedding: {
    public: ["Only the land design: its shape, size and property line", "Every plant and place on the map, with its label", "The climate, hardiness zone and ecoregion name", "The title, the few words and the signature you choose"],
    private: ["Your names, unless you sign with one", "The circle, the households, who is coming, who is bringing what, and the day", "The journal, our words, the family you remember, and your notes", "Emails, links, and where exactly the land is"],
  },
} as const;

/**
 * Share this design with everyone. What sharing makes public, in two short
 * lists; a title, a few words, an optional signature and the ground picture
 * (off unless ticked); and once shared, the public link, a renew and a way
 * back to private. It checks what would be public before the button can be
 * pressed, so a name that slipped into a plant's label is found here, not
 * after the fact.
 */
function ShareCard() {
  const { view, share, sample, busy } = useWedding();
  const plan = view.plan;
  const isLand = plan.kind === "land";
  const lists = isLand ? SHARE_LISTS.land : SHARE_LISTS.wedding;
  const shared = plan.shared;
  const hasPicture = !!plan.land.image;
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(shared?.title ?? (isLand ? (plan.name ?? "") : ""));
  const [about, setAbout] = useState(shared?.about ?? "");
  const [by, setBy] = useState(shared?.by ?? "");
  const [picture, setPicture] = useState(shared?.picture ?? false);
  const [done, setDone] = useState<"" | "shared" | "renewed" | "private">("");
  const open = !shared || editing;

  // what would be public right now, checked against everything private in this design
  const found = useMemo(() => {
    const draft = { id: "draftdraft00", title: title.trim() || "Untitled", picture: picture && hasPicture, at: "", renewedAt: "", ...(about.trim() ? { about: about.trim() } : {}), ...(by.trim() ? { by: by.trim() } : {}) };
    const src = { plan, circle: view.circle, after: view.after, priv: { emails: view.couple?.email ? { [view.seat ?? "a"]: view.couple.email } : {} } };
    return leaks(publicCopy(src, draft), src);
  }, [plan, view.circle, view.after, view.couple?.email, view.seat, title, about, by, picture, hasPicture]);

  const ready = title.trim().length >= COMMONS_LIMITS.titleMin && !found.length && !sample && !busy;
  const takenDown = !shared && view.after.journal.some((j) => j.private && (j.text === TAKEN_DOWN || j.text === TAKEN_DOWN_BEFORE));
  const url = shared ? `${typeof window === "undefined" ? "https://multiplayer.earth" : window.location.origin}/space/d/${shared.id}` : "";

  async function send() {
    const ok = await share({ title: title.trim(), ...(about.trim() ? { about: about.trim() } : {}), ...(by.trim() ? { by: by.trim() } : {}), picture: picture && hasPicture });
    if (ok) {
      setDone(shared ? "renewed" : "shared");
      setEditing(false);
    }
  }
  async function back() {
    if (await share(null)) {
      setDone("private");
      setEditing(false);
    }
  }

  return (
    <Card className="mt-4" as="section" aria-labelledby="share-title">
      <h2 id="share-title" className="m-0 text-[1.3rem] font-medium">
        {shared ? "Shared with everyone" : "Share this design with everyone"}
      </h2>
      <p className="wr-hint">
        {isLand
          ? "Everything stays private until you choose. If you share, a separate public copy of your map is made, so others can learn from it. Your design itself does not change."
          : unwed(plan, "Everything stays private until you choose. A wedding shares only its land design, never anything of the rite or its people. A separate public copy of the map is made, and your wedding itself does not change.")}
      </p>
      <p className="wr-hint mt-3" data-report-line>
        {SETTINGS_MORE.report}
      </p>
      {takenDown ? (
        <Notice tone="care" title={false} className="mt-3">
          <p className="m-0">{TAKEN_DOWN}</p>
        </Notice>
      ) : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <h3 className="wr-label m-0">What becomes public</h3>
          <ul className="mb-0 mt-2 list-disc space-y-1 pl-5 text-[0.98rem]">
            {lists.public.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="wr-label m-0">What never does</h3>
          <ul className="mb-0 mt-2 list-disc space-y-1 pl-5 text-[0.98rem]">
            {lists.private.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </div>

      {shared ? (
        <div className="mt-4">
          <Notice tone="good" title={done === "renewed" ? "The public copy is renewed" : "Your design is shared"}>
            <p className="m-0">Anyone with this address can see it, and it is listed in the shared library. It does not follow your later changes by itself. Renew it when you want people to see them.</p>
          </Notice>
          <LinkBox title="The public link" note="This one is for everyone, so it is safe to post." url={url} shareText={shared.title} />
          <ButtonRow className="mt-3">
            <Button variant="outline" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
              Renew the public copy
            </Button>
            <Button variant="outline" onClick={() => void back()} disabled={busy}>
              Make it private again
            </Button>
            <Button href={`/space/d/${shared.id}`} variant="quiet">
              See the public page
            </Button>
          </ButtonRow>
        </div>
      ) : null}
      {done === "private" && !shared ? (
        <Notice tone="good" title="Private again" className="mt-4">
          <p className="m-0">The public copy, its picture and its place in the library are gone. Your design was never changed.</p>
        </Notice>
      ) : null}

      {open ? (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) void send();
          }}
        >
          <Field label="A title for it" hint="Three to eighty letters, such as Hill Farm food forest." value={title} maxLength={COMMONS_LIMITS.title} onChange={(e) => setTitle(e.target.value)} />
          <TextArea label="A few words about it (optional)" hint="What you were hoping for, what you learned. Plain words, no web addresses." value={about} maxLength={COMMONS_LIMITS.about} rows={3} onChange={(e) => setAbout(e.target.value)} />
          <Field label="Sign it with (optional)" hint="Leave it empty to share without a name. Whatever you type here is public." value={by} maxLength={COMMONS_LIMITS.by} onChange={(e) => setBy(e.target.value)} />
          {hasPicture ? (
            <Check
              label="Share the picture under the map too"
              hint="An aerial picture can show where your land is. Leave this off unless you are happy for people to find it."
              checked={picture}
              onChange={(e) => setPicture(e.target.checked)}
            />
          ) : null}
          <TakenOut
            words={[
              { what: "The title", typed: title, cleaned: cleanText(title, COMMONS_LIMITS.title) },
              { what: "The few words", typed: about, cleaned: cleanText(about, COMMONS_LIMITS.about) },
              { what: "The signature", typed: by, cleaned: cleanText(by, COMMONS_LIMITS.by) },
            ]}
          />
          {found.length ? (
            <Notice tone="ask" title="Something private is in what you would share">
              <p className="m-0">
                I found {found.slice(0, 4).join(", ")} in your plant labels or your words. Change that word in your design, or sign it with that name on purpose, and then share.
              </p>
            </Notice>
          ) : null}
          {sample ? <p className="wr-hint mt-2">This is the sample, so nothing is shared.</p> : null}
          <ButtonRow className="mt-3">
            <Button type="submit" disabled={!ready}>
              {shared ? "Renew the public copy" : "Share this design with everyone"}
            </Button>
            {shared ? (
              <Button variant="quiet" onClick={() => setEditing(false)}>
                Keep it as it is
              </Button>
            ) : null}
          </ButtonRow>
        </form>
      ) : null}
    </Card>
  );
}

export default function SettingsStage() {
  const { view, act, links, sample, base } = useWedding();
  const plan = view.plan;
  const isLand = plan.kind === "land";
  const copy = isLand ? { title: STAGE_COPY.settings.title, lead: LAND_COPY.settingsLead } : STAGE_COPY.settings;
  const settings = plan.settings;
  const me: Seat = view.seat ?? "a";
  const bJoined = plan.couple.seats.b.joined;
  const ask = view.couple?.deleteAsk;
  const hasGuest = !!view.couple?.hasGuestLink;
  const { href } = useStage();
  const hasLiving = stagesFor(view.role, plan.kind, !!plan.plantingDay).some((s) => s.id === "living");
  // a design begun alone has a page for who it hopes to meet
  const alone = isLand && !bJoined;

  const [all, setAll] = useState<Links | null>(null);
  const [round, setRound] = useState(0);
  const [confirming, setConfirming] = useState<Kind | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [goodbye, setGoodbye] = useState(false);
  const [exporting, setExporting] = useState<"" | "working" | "failed">("");

  useEffect(() => {
    if (sample) return;
    let alive = true;
    void links().then((l) => {
      if (!alive) return;
      setAll(l);
      // lane TRUST: a replaced link is the one this browser remembers from now on
      if (l?.me) touchDesign(plan.id, me, { key: l.me });
    });
    return () => {
      alive = false;
    };
  }, [sample, links, round, hasGuest, bJoined]);

  const [month, day] = settings.familyDay.split("-").map(Number);
  const setFamilyDay = (m: number, d: number) => void act({ step: "settings.set", familyDay: `${pad(m)}-${pad(Math.min(d, DAYS[m - 1]))}` });

  const speakersValue = settings.speakers.join("");
  const nameOf = (s: Seat) => cap(who(plan, s).call);
  const otherOne = (s: Seat) => (isLand ? who(plan, s).name ?? "Your co-designer" : cap(who(plan, s).call));

  async function rotate(kind: Kind) {
    const r = await act({ step: "link.rotate", kind });
    setConfirming(null);
    if (r) setRound((n) => n + 1);
  }

  const replace = (kind: Kind) => (
    <Button variant="quiet" onClick={() => setConfirming(confirming === kind ? null : kind)} aria-expanded={confirming === kind}>
      Replace this link
    </Button>
  );
  const confirmBox = (kind: Kind) =>
    confirming === kind ? (
      <Notice tone="ask" title="Replace this link">
        <p className="m-0">The old link stops working at once. {kind === "me" ? "You will be moved to the new one, and any other phone or computer of yours will need it." : "Anyone who has it will need the new one."}</p>
        <ButtonRow className="mt-2">
          <Button onClick={() => void rotate(kind)}>Replace it</Button>
          <Button variant="quiet" onClick={() => setConfirming(null)}>
            Keep it
          </Button>
        </ButtonRow>
      </Notice>
    ) : null;

  async function download() {
    setExporting("working");
    try {
      const sid = base.split("/")[2] ?? "";
      // lane TRUST: one zip with the design, the picture under the map, every photo and a README
      const res = await fetch("/api/w/download", { headers: { "X-Wedding": sid }, credentials: "same-origin" });
      if (!res.ok) throw new Error("download");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const named = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1];
      a.download = named ?? `${isLand ? "my-design" : plan.couple.together ? "our-space-of-love" : "our-wedding"}-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setExporting("");
    } catch {
      setExporting("failed");
    }
  }

  async function deleteAsk() {
    const r = await act({ step: "delete.ask" });
    if (r?.deleted) {
      // lane TRUST: a deleted design leaves this browser's list of designs
      forgetDesign(plan.id);
      setGoodbye(true);
    }
    setTyped("");
  }

  if (goodbye) {
    return (
      <Page title="Goodbye" lead="Everything has been deleted. Thank you for walking this with me.">
        <ButtonRow className="mt-4">
          <Button href="/space">Go to Space of Love</Button>
        </ButtonRow>
      </Page>
    );
  }

  const linkCard = (kind: Kind, title: string, note: string, key?: string, shareText?: string) =>
    key ? (
      <div key={kind}>
        <LinkBox title={title} note={note} url={linkFor(key)} shareText={shareText} extra={replace(kind)} />
        {confirmBox(kind)}
      </div>
    ) : null;

  const deadline = ask ? new Date(new Date(ask.at).getTime() + 3 * 86400000) : null;
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

  return (
    <Page title={copy.title} lead={copy.lead}>
      {isLand ? <PlantingDayCall className="mt-2" /> : null}

      {hasLiving ? (
        <Card className={isLand ? "mt-4" : "mt-2"} as="section" aria-labelledby="forwhom-link">
          <h2 id="forwhom-link" className="m-0 text-[1.3rem] font-medium">
            {SETTINGS_MORE.forWhom.title}
          </h2>
          <p className="wr-hint">{SETTINGS_MORE.forWhom.text}</p>
          <ButtonRow className="mt-2">
            <Button variant="outline" href={`${href("living")}#forwhom`}>
              {SETTINGS_MORE.forWhom.link}
            </Button>
          </ButtonRow>
        </Card>
      ) : (
        <div className={isLand ? "mt-4" : "mt-2"}>
          <ForWhom />
        </div>
      )}

      {alone ? (
        // one fold, not two inside each other: a single tap opens it
        <div className="mt-4">
          <WhoIHopeToMeet />
        </div>
      ) : (
        <LandLoveStory />
      )}

      {/* lane NUDGE: the weekly rest day */}
      <RestDayCard />

      {isLand ? null : (
      <>
      <Card className="mt-4">
        <h2 className="m-0 text-[1.3rem] font-medium">{unwed(plan, "The wedding day")}</h2>
        <Segmented
          label="Who tells the land from the mound"
          options={[
            { value: "a", label: nameOf("a") },
            { value: "b", label: nameOf("b") },
            { value: "ab", label: `Both in turns, ${who(plan, "a").call} first` },
            { value: "ba", label: `Both in turns, ${who(plan, "b").call} first` },
          ]}
          value={speakersValue}
          onChange={(v) => void act({ step: "settings.set", speakers: v.split("") as Seat[] })}
        />
        <Segmented
          label="Who sets the crown"
          className="mt-4"
          options={(["a", "b", "each"] as const).map((c) => ({ value: c, label: crownLine({ couple: plan.couple, settings: { ...settings, crowning: c } }) }))}
          value={settings.crowning}
          onChange={(crowning) => void act({ step: "settings.set", crowning })}
        />
        <p className="wr-hint mt-3">In the books, one of the two tells the land, and the other sets the crown. The words of the day follow what you choose here, and nothing you wrote is lost.</p>
      </Card>

      <Card className="mt-4">
        <h2 className="m-0 text-[1.3rem] font-medium">Your guests</h2>
        <Check
          label="Guests see each other's first names on the map"
          hint="Only first names, never emails. Turn it off and guests see only their own."
          checked={settings.showNames}
          onChange={(e) => void act({ step: "settings.set", showNames: e.target.checked })}
        />
      </Card>

      <Card className="mt-4">
        <h2 className="m-0 text-[1.3rem] font-medium">My Family Day</h2>
        <p className="wr-hint">One day a year, everyone who belongs to this land comes back. The books name the twenty-ninth of August. Choose your own.</p>
        <div className="grid grid-cols-2 gap-3">
          <Select label="Month" value={String(month)} onChange={(e) => setFamilyDay(Number(e.target.value), day)} options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} />
          <Select
            label="Day"
            value={String(day)}
            onChange={(e) => setFamilyDay(month, Number(e.target.value))}
            options={Array.from({ length: DAYS[month - 1] }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
          />
        </div>
        <div className="mt-4">
          <Check
            label="Show the eight holidays of the year on the living map"
            checked={settings.holidays}
            onChange={(e) => void act({ step: "settings.set", holidays: e.target.checked })}
          />
        </div>
      </Card>
      </>
      )}

      <Card className="mt-4">
        <h2 className="m-0 text-[1.3rem] font-medium">Your email</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = (email ?? view.couple?.email ?? "").trim();
            void act({ step: "email.set", email: v || null });
            setEmail(null);
          }}
        >
          <Field
            label="Your email for signing back in"
            hint="So you can get back in from another phone or computer. Only you see it. Leave it empty to remove it."
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email ?? view.couple?.email ?? ""}
            onChange={(e) => setEmail(e.target.value)}
          />
          <ButtonRow className="mt-2">
            <Button type="submit" variant="outline" disabled={email === null}>
              Save this email
            </Button>
          </ButtonRow>
        </form>
      </Card>

      <Card className="mt-4">
        <h2 className="m-0 text-[1.3rem] font-medium">The links</h2>
        <p className="wr-hint">Each link is a key. Replacing one makes a new key, and the old one stops working at once.</p>
        {sample ? (
          <p className="mt-2">{SAMPLE_LINKS_NOTE}</p>
        ) : all ? (
          <>
            {linkCard("me", isLand ? LAND_COPY.mine : "Your private link", isLand ? LAND_COPY.meNote : unwed(plan, "Keep it like a house key. It opens your wedding as you."), all.me)}
            {linkCard(
              "invite",
              isLand ? LAND_COPY.inviteTitle : "Invitation for your beloved",
              isLand ? LAND_COPY.inviteNote : "Not used yet. The first person to open it becomes your beloved.",
              all.invite,
              isLand ? LAND_COPY.inviteShare : plan.couple.together ? NEW_WAY.together.inviteShare : "Come and plan our wedding with me.",
            )}
            {linkCard(
              "elder",
              isLand ? LAND_COPY.elderLinkTitle : "Link for your elders",
              isLand ? LAND_COPY.elderSettingsNote : "They see the design and can leave thoughts.",
              all.elder,
            )}
            {isLand ? null : (
            <div className="mt-6">
              <Check
                label="An open link for guests"
                hint="One link anyone can use to come and choose a gift. Turn it off and it stops working."
                checked={hasGuest}
                onChange={(e) => void act({ step: "guestLink.set", on: e.target.checked })}
              />
              {hasGuest ? linkCard("guest", "Open guest link", "Send it to your whole circle.", all.guest, unwed(plan, "Come and choose a tree for our wedding.")) : null}
            </div>
            )}
          </>
        ) : (
          <p className="mt-2">One moment, while the links are found.</p>
        )}
      </Card>

      <ShareCard />
      {/* lane SETTLE: begin, open or join a settlement of many domains */}
      <SettlementCard />

      {!sample ? (
        <Card className="mt-4">
          <h2 className="m-0 text-[1.3rem] font-medium">Download everything</h2>
          <p className="wr-hint">{isLand ? LAND_COPY.downloadHint : unwed(plan, "One zip file with the whole wedding in it: the design, the circle, your notes, the picture under the map and every photo, with a note inside saying what each file is. Keep it somewhere safe.")}</p>
          <ButtonRow className="mt-2">
            <Button variant="outline" onClick={() => void download()} disabled={exporting === "working"}>
              {exporting === "working" ? "Preparing" : "Download everything"}
            </Button>
          </ButtonRow>
          {exporting === "failed" ? <p className="wr-error mt-2">That did not work. Try again in a moment.</p> : null}
        </Card>
      ) : null}

      <section aria-labelledby="priv" className="mt-8">
        <h2 id="priv" className="m-0 text-[1.3rem] font-medium">
          How this is kept private
        </h2>
        {(isLand ? LAND_COPY.privacy : PRIVACY_NOTE.map((p) => unwed(plan, p))).map((p) => (
          <p key={p.slice(0, 20)} className="mt-3 text-[1rem] text-[var(--wr-soft)]">
            {p}
          </p>
        ))}
      </section>

      <Card tone="plain" className="mt-8">
        <h2 className="m-0 text-[1.3rem] font-medium">Delete everything</h2>
        {ask && deadline ? (
          <>
            <Notice tone="care" title="A delete is waiting">
              <p className="m-0">
                {ask.by === me ? "You" : otherOne(ask.by)} asked to delete this {isLand ? "design" : plan.couple.together ? "Space of Love" : "wedding"} on {fmt(new Date(ask.at))}. It will be deleted on {fmt(deadline)}. Until then, you can both download a copy.
              </p>
            </Notice>
            {ask.by === me ? (
              <ButtonRow className="mt-3">
                <Button onClick={() => void act({ step: "delete.cancel" })}>Cancel the delete</Button>
              </ButtonRow>
            ) : (
              <p className="wr-hint mt-2">Only the one who asked can cancel it.</p>
            )}
          </>
        ) : (
          <>
            <p className="wr-hint">
              {isLand ? LAND_COPY.deleteHint : "This removes the design, the circle and every link, for good."}{" "}
              {isLand
                ? bJoined
                  ? LAND_COPY.deleteWaits
                  : LAND_COPY.deleteNow
                : bJoined
                  ? "Because your beloved has joined, it waits three days first, so they can save a copy."
                  : "Your beloved has not joined, so it happens at once."}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (typed.trim().toLowerCase() === PHRASE) void deleteAsk();
              }}
            >
              <Field label={`Type "${PHRASE}" to go ahead`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
              <ButtonRow className="mt-2">
                <Button type="submit" variant="outline" disabled={typed.trim().toLowerCase() !== PHRASE}>
                  Delete everything
                </Button>
              </ButtonRow>
            </form>
          </>
        )}
      </Card>
    </Page>
  );
}
