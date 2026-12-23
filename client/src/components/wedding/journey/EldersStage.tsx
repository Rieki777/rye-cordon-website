/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "elders" stage, with two faces. An elder sees the design as a map,
 * taps the land to pin a thought (or uses a plain form that needs no
 * tapping), and reads what other elders have said. The couple see how to
 * share the elder link, every suggestion pinned on the map with who said
 * it, buttons to take each one up or thank the elder and set it down, and
 * the blessing, which locks nothing and can be undone.
 * In a land design this is "Other eyes": an elder is anyone whose eye you
 * trust, the words are the first person's, and there is no blessing.
 */

import { useEffect, useMemo, useState } from "react";
import LandMap from "@/components/wedding/map/LandMap";
import MapFrame from "@/components/wedding/map/MapFrame";
import { Button, ButtonRow, Card, Chip, Empty, Field, Notice, Page, Select, Sheet, TextArea } from "@/components/wedding/kit";
import { LinkBox, SAMPLE_LINKS_NOTE } from "@/components/wedding/journey/parts";
import { aboutGroups, aboutSpot } from "@/components/wedding/journey/elderAbout";
import { useStage } from "@/components/wedding/nav";
import { linkFor, useWedding } from "@/components/wedding/store";
import { ELDER_PROMPTS, LAND_COPY, STAGE_COPY } from "@shared/wedding/copy";
import { itemName } from "@shared/wedding/geometry";
import { coupleTitle, designingAlone, designTitle, who } from "@shared/wedding/terms";
import { LIMITS, ROLE_KIND, type Item, type Plan, type Point, type Suggestion } from "@shared/wedding/types";

const NAME_KEY = "wr-elder-name";

/** What the couple did with a thought, as the elder reads it. */
export const DECIDED_WORDS = { accepted: "Taken up", declined: "Thanked, and left as it is" } as const;

const when = (iso: string) => {
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  } catch {
    return iso.slice(0, 10);
  }
};

const itemOf = (plan: Plan, id?: string) => (id ? plan.items.find((i) => i.id === id) : undefined);
const aboutLine = (plan: Plan, s: Suggestion) => {
  const it = itemOf(plan, s.itemId);
  return it ? `About ${it.label || itemName(it)}` : "About a spot on the land";
};

export default function EldersStage() {
  const { view } = useWedding();
  return view.role === "elder" ? <ElderFace /> : <CoupleFace />;
}

/* ---------------- the elder's face ---------------- */

function ElderFace() {
  const { view, act } = useWedding();
  const plan = view.plan;
  const isLand = plan.kind === "land";
  const prompts = isLand ? LAND_COPY.prompts : ELDER_PROMPTS;
  const suggestions = plan.elders.suggestions;
  const [spot, setSpot] = useState<Point | null>(null);
  const [about, setAbout] = useState<string>("");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [thanks, setThanks] = useState(false);
  const groups = useMemo(() => aboutGroups(plan), [plan]);

  useEffect(() => {
    try {
      setName(window.localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      /* storage can be blocked */
    }
  }, []);

  const rememberName = (n: string) => {
    try {
      window.localStorage.setItem(NAME_KEY, n);
    } catch {
      /* storage can be blocked */
    }
  };

  const pins = suggestions.map((s) => ({ id: s.id, at: s.at, kind: "suggestion" as const, label: s.name }));

  async function send(at: Point, itemId?: string) {
    const nm = name.trim();
    const tx = text.trim();
    if (!nm || !tx) return false;
    rememberName(nm);
    const r = await act({ step: "suggestion.add", at, text: tx, name: nm, ...(itemId ? { itemId } : {}) });
    if (r) {
      setText("");
      setSpot(null);
      setThanks(true);
      return true;
    }
    return false;
  }

  const chosen = about ? aboutSpot(plan, about) : null;
  const blessed = !isLand ? plan.elders.blessedAt : undefined;

  return (
    <Page
      wide
      eyebrow={isLand ? LAND_COPY.elderEyebrow : "For our elders. You can look and suggest"}
      title={isLand ? `${designTitle(plan)} ${LAND_COPY.elderAsks}` : `${coupleTitle(plan)} ${[who(plan, "a").name, who(plan, "b").name].filter(Boolean).length === 1 ? "asks" : "ask"} for your eyes`}
      lead={isLand ? LAND_COPY.elderLead : "This is the land we have designed. Tap anywhere on it to leave a thought. What are we not seeing yet?"}
    >
      {blessed ? (
        <Notice tone="good" title="Blessed" className="mb-4">
          <p className="m-0" data-elder-blessed>
            {coupleTitle(plan)} marked this design as blessed by their elders on {when(blessed)}. Thank you for your eyes.
          </p>
        </Notice>
      ) : null}
      <div className="mt-2 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <MapFrame plan={plan}>
            <LandMap
              plan={plan}
              season="summer"
              years={20}
              pins={pins}
              onLand={(p) => {
                setThanks(false);
                setSpot(p);
              }}
              label="The design as a map, in summer, twenty years on. Tap bare land to leave a thought there."
            />
          </MapFrame>
          <p className="wr-hint mt-2">{isLand ? LAND_COPY.pinNote : "Summer, twenty years from now. Each pin is a thought an elder has left."}</p>
        </div>

        <div>
          <Card tone="gold">
            <h2 className="m-0 text-[1.2rem] font-medium">{designingAlone(plan) ? "A few things I would love your answer to" : "Some things we would love your answer to"}</h2>
            <ul className="mb-0 mt-2 list-disc space-y-2 pl-5">
              {prompts.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Card>

          <div className="mt-4" role="status" aria-live="polite">
            {thanks ? (
              <Notice tone="good" title="Thank you">
                Your thought has been left with them.
              </Notice>
            ) : null}
          </div>

          {/* a form is for the screen: on paper the page is what has been designed and said (lane 4, CP-F13) */}
          <Card className="mt-4 print:hidden">
            <h2 className="m-0 text-[1.2rem] font-medium">Leave a thought about a place or a tree</h2>
            <p className="wr-hint">If tapping the map is hard, you can choose here instead.</p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!chosen?.at) return;
                await send(chosen.at, chosen.itemId);
              }}
            >
              <Select label="Leave a thought about" hint={groups.length > 1 ? undefined : "Nothing is placed on the land yet. Tap the map to leave a thought on the land."} value={about} onChange={(e) => setAbout(e.target.value)}>
                <option value="">Choose one</option>
                {groups.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
              <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} autoComplete="name" />
              <TextArea label="Your thought" value={text} onChange={(e) => { setText(e.target.value); setThanks(false); }} maxLength={LIMITS.note} rows={4} />
              <ButtonRow className="mt-3">
                <Button type="submit" disabled={!chosen?.at || !name.trim() || !text.trim()} aria-describedby="elder-need">
                  Leave this with them
                </Button>
              </ButtonRow>
              <p className="wr-hint mt-2" id="elder-need" role="status">
                {thanks ? "Left with them. Thank you." : !chosen?.at ? "Choose a place or a tree above, or tap the map." : !name.trim() ? "Add your name to leave this." : !text.trim() ? "Write a few words to leave this." : ""}
              </p>
            </form>
          </Card>
        </div>
      </div>

      <section aria-labelledby="said" className="mt-10">
        <h2 id="said" className="m-0 text-[1.4rem] font-medium">
          What has been said so far
        </h2>
        {suggestions.length === 0 ? (
          <Empty>Nothing yet. You could be the first.</Empty>
        ) : (
          <ul className="m-0 mt-3 list-none space-y-3 p-0">
            {suggestions.map((s) => (
              <li key={s.id}>
                <Card tone={s.decided === "accepted" ? "selected" : "plain"}>
                  <p className="m-0 flex flex-wrap items-center gap-2 text-[0.95rem] text-[var(--wr-soft)]">
                    <span>
                      {aboutLine(plan, s)}. Pinned by {s.name}
                    </span>
                    {s.decided ? <Chip tone={s.decided === "accepted" ? "forest" : undefined}>{DECIDED_WORDS[s.decided]}</Chip> : null}
                  </p>
                  <p className="m-0 mt-1">{s.text}</p>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Sheet
        open={spot !== null}
        onClose={() => setSpot(null)}
        title="Leave a thought here"
        footer={
          <>
            <Button disabled={!name.trim() || !text.trim()} onClick={() => spot && void send(spot)} aria-describedby="elder-spot-need">
              Leave this with them
            </Button>
            <p className="wr-hint mt-2" id="elder-spot-need" role="status">
              {!name.trim() ? "Add your name to leave this." : !text.trim() ? "Write a few words to leave this." : ""}
            </p>
          </>
        }
      >
        <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} autoComplete="name" />
        <TextArea label="Your thought" value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMITS.note} rows={5} />
      </Sheet>
    </Page>
  );
}

/* ---------------- the couple's face ---------------- */

function CoupleFace() {
  const { view, act, links, sample } = useWedding();
  const { href } = useStage();
  const plan = view.plan;
  const isLand = plan.kind === "land";
  const copy = isLand ? LAND_COPY.elders : STAGE_COPY.elders;
  const suggestions = plan.elders.suggestions;
  const blessed = plan.elders.blessedAt;
  const [elder, setElder] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (sample) return;
    let alive = true;
    void links().then((l) => {
      if (alive) setElder(l?.elder ?? null);
    });
    return () => {
      alive = false;
    };
  }, [sample, links, round]);

  const pins = suggestions.map((s) => ({ id: s.id, at: s.at, kind: "suggestion" as const, label: s.name }));
  const open = suggestions.filter((s) => !s.decided);

  return (
    <Page wide title={copy.title} lead={copy.lead} hand={copy.hand}>
      <div className="mt-2 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <MapFrame plan={plan}>
            <LandMap
              plan={plan}
              season="summer"
              years={20}
              pins={pins}
              label={isLand ? "The design as a map, with the thoughts left by other eyes pinned on it." : "The design as a map, with the thoughts your elders have left pinned on it."}
            />
          </MapFrame>
          <p className="wr-hint mt-2">{isLand ? LAND_COPY.pinNote : "Summer, twenty years from now. Each pin is a thought from an elder."}</p>
        </div>

        <div>
          <Card>
            <h2 className="m-0 text-[1.2rem] font-medium">How to share it</h2>
            <p className="wr-hint">{isLand ? LAND_COPY.elderShare : "Send this link to the elders of both families. They see the map and can leave thoughts. They cannot change anything."}</p>
            {sample ? (
              <p className="mt-2">{SAMPLE_LINKS_NOTE}</p>
            ) : elder ? (
              <>
                <LinkBox
                  title={isLand ? LAND_COPY.elderLinkTitle : "Link for your elders"}
                  url={linkFor(elder)}
                  shareText={isLand ? LAND_COPY.elderShareText : "We have designed our land. Would you look at it and tell us what we cannot see yet?"}
                  extra={
                    <Button variant="quiet" onClick={() => setConfirm(true)}>
                      Replace this link
                    </Button>
                  }
                />
                {confirm ? (
                  <Notice tone="ask" title="Replace the elder link">
                    <p className="m-0">The old link stops working at once. Elders who have it will need the new one.</p>
                    <ButtonRow className="mt-2">
                      <Button
                        onClick={async () => {
                          const r = await act({ step: "link.rotate", kind: "elder" });
                          if (r) {
                            setConfirm(false);
                            setRound((n) => n + 1);
                          }
                        }}
                      >
                        Replace it
                      </Button>
                      <Button variant="quiet" onClick={() => setConfirm(false)}>
                        Keep it
                      </Button>
                    </ButtonRow>
                  </Notice>
                ) : null}
              </>
            ) : (
              <p className="mt-2">One moment, while the link is found.</p>
            )}
          </Card>

          {isLand ? null : (
          <Card tone={blessed ? "gold" : "plain"} className="mt-4">
            <h2 className="m-0 text-[1.2rem] font-medium">Blessed by our elders</h2>
            {blessed ? (
              <>
                <p className="m-0">Marked as blessed on {when(blessed)}.</p>
                <p className="wr-hint">It locks nothing. You can still change the design, and you can take this back.</p>
                <ButtonRow className="mt-2">
                  <Button variant="outline" onClick={() => void act({ step: "elders.bless", blessed: false })}>
                    Take the blessing back
                  </Button>
                </ButtonRow>
              </>
            ) : (
              <>
                <p className="wr-hint">When your elders have looked it over, mark the design as blessed. It locks nothing, and you can undo it.</p>
                <ButtonRow className="mt-2">
                  <Button onClick={() => void act({ step: "elders.bless", blessed: true })}>Our elders have blessed this design</Button>
                </ButtonRow>
              </>
            )}
          </Card>
          )}
        </div>
      </div>

      <section aria-labelledby="thoughts" className="mt-10">
        <h2 id="thoughts" className="m-0 text-[1.4rem] font-medium">
          {isLand ? LAND_COPY.said : "What your elders have said"}
        </h2>
        {suggestions.length === 0 ? (
          <Empty>{isLand ? LAND_COPY.saidEmpty : "Nothing yet. When an elder leaves a thought, it appears here and as a pin on the map."}</Empty>
        ) : (
          <>
            <p className="wr-hint">{open.length ? `${open.length} waiting for your answer.` : "Every thought has an answer."}</p>
            <ul className="m-0 mt-3 list-none space-y-3 p-0">
              {suggestions.map((s) => (
                <li key={s.id}>
                  <Card tone={s.decided === "accepted" ? "selected" : "plain"}>
                    <p className="m-0 flex flex-wrap items-center gap-2 text-[0.95rem] text-[var(--wr-soft)]">
                      <span>
                        {aboutLine(plan, s)}. Said by {s.name}
                      </span>
                      {s.decided === "accepted" ? <Chip tone="forest">Taken up</Chip> : null}
                      {s.decided === "declined" ? <Chip>{DECIDED_WORDS.declined}</Chip> : null}
                    </p>
                    <p className="m-0 mt-1">{s.text}</p>
                    <ButtonRow className="mt-3">
                      {s.decided !== "accepted" ? (
                        <Button onClick={() => void act({ step: "suggestion.decide", id: s.id, accept: true })}>Take it up</Button>
                      ) : null}
                      {s.decided === "accepted" ? (
                        <Button variant="quiet" onClick={() => void act({ step: "suggestion.decide", id: s.id, accept: false })}>
                          Set this down after all
                        </Button>
                      ) : s.decided !== "declined" ? (
                        <Button variant="outline" onClick={() => void act({ step: "suggestion.decide", id: s.id, accept: false })}>
                          Thank them, and leave it as it is
                        </Button>
                      ) : null}
                    </ButtonRow>
                  </Card>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {isLand ? null : (
        <ButtonRow className="mt-8">
          <Button href={href("visiting")} size="large">
            On to the visiting
          </Button>
        </ButtonRow>
      )}
    </Page>
  );
}
