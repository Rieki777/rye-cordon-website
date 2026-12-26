/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Seven questions: a private reflection for each partner. No book has such a
 * list, so each question stands beside a line the books do tell, with its page.
 * The stage's id is still "conditions", because it is kept in designs. Answers are
 * kept on this phone while typing and only leave it when the partner presses
 * "Share with your beloved". Until both have shared, each sees only their own
 * words. Then they read each other side by side, with no score. The deeper
 * teachings appear as invitations: questions 2 and 6 carry "a thing to
 * consider", and the rest wait under "More from the books". Their words come
 * from copy.ts and canon.ts exactly as written. This page is for the two
 * partners only.
 */

import { useEffect, useRef, useState } from "react";
import { Button, ButtonRow, Card, Chip, Hand, Page, TextArea } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { ADDONS, CONDITIONS, KIN_WORDS, PRIVACY_NOTE, REMEMBRANCE, STAGE_COPY } from "@shared/wedding/copy";
import { other, unwed, who } from "@shared/wedding/terms";
import { LIMITS, type AddonId, type Seat } from "@shared/wedding/types";
import { AddonBlock } from "./AddonBlock";
import { Tellings } from "./FirstNight";
import { cap, cleanAnswers, draftKey, readDraft, writeDraft } from "./helpers";

/** The teachings that wait under "More from the books", in this order. */
const MORE: AddonId[] = ["forty-days", "no-divorce", "two-nights", "first-night", "child-tree", "kin", "remembrance"];

export default function ConditionsStage() {
  const { view } = useWedding();
  if (view.role !== "partner" || !view.seat) {
    return <Page title="This page is for the couple" lead="These seven questions are private to the two partners." />;
  }
  return <Conditions seat={view.seat} />;
}

function Conditions({ seat }: { seat: Seat }) {
  const { view, act, busy, error, sample } = useWedding();
  // a couple already together marries a land, so what they keep is kept with their Space of Love
  const keepLabel = unwed(view.plan, "Keep this with your wedding");
  const c = STAGE_COPY.conditions;
  const plan = view.plan;
  const me = who(plan, seat);
  const you = who(plan, other(seat));
  const couple = view.couple;
  const key = draftKey(plan.id, seat);

  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState<Set<AddonId>>(new Set());
  // the sample saves nothing anywhere, so it keeps no drafts either
  const [drafts, setDrafts] = useState<Record<string, string>>(() => (sample ? {} : readDraft(key)));

  useEffect(() => {
    setDrafts(sample ? {} : readDraft(key));
  }, [key, sample]);

  // on a new phone, bring back the words already shared, once
  const filled = useRef(false);
  const mine = couple?.reflections?.[seat]?.answers;
  useEffect(() => {
    if (filled.current || !mine) return;
    filled.current = true;
    setDrafts((d) => {
      const next = { ...d };
      for (const [id, text] of Object.entries(mine)) if (!next[id]) next[id] = text;
      return next;
    });
  }, [mine]);

  const write = (id: string, text: string) => {
    setDrafts((d) => {
      const next = { ...d, [id]: text };
      if (!sample) writeDraft(key, next);
      return next;
    });
  };

  const addons = couple?.addons ?? {};
  const keep = (id: AddonId) => (on: boolean) => void act({ step: "addon.set", id, on });
  const answers = cleanAnswers(drafts);
  const hasAnswer = (id: string) => !!drafts[id]?.trim();
  const iShared = !!couple?.shared[seat];
  const theyShared = !!couple?.shared[other(seat)];
  const reflections = couple?.reflections;

  const standing = reflections
    ? "You have both shared. Each question shows your words side by side."
    : iShared
      ? `You have shared. ${cap(you.call)} has not yet.`
      : theyShared
        ? `${cap(you.call)} has shared. You have not yet.`
        : "Neither of you has shared yet.";

  const moreIds = MORE.filter((id) => id !== "kin" || plan.couple.children);

  return (
    <Page eyebrow={`${cap(me.call)} · yours alone until you share`} title={c.title} lead={c.lead} hand={c.hand}>
      <p className="m-0 mb-4">{PRIVACY_NOTE[1]}</p>
      {sample ? (
        <p className="m-0 mb-4 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          {cap(who(plan, "a").call)} and {who(plan, "b").call} wrote these. Change anything you like: it is gone when you reload.
        </p>
      ) : null}

      <h2 className="sr-only">The seven questions</h2>
      <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
        {CONDITIONS.map((cond) => {
          const isOpen = open === cond.id;
          const addon = cond.consider ? ADDONS[cond.consider] : undefined;
          const panel = `cond-${cond.id}`;
          return (
            <li key={cond.id}>
              <Card tone={isOpen ? "selected" : "plain"} className="!p-0">
                <h3 className="m-0 text-base font-semibold">
                  <button
                    type="button"
                    className="flex min-h-[52px] w-full items-center gap-3 rounded-[inherit] bg-transparent px-3.5 py-2 text-left"
                    style={{ font: "inherit", color: "inherit", cursor: "pointer", border: 0 }}
                    aria-expanded={isOpen}
                    aria-controls={panel}
                    onClick={() => setOpen(isOpen ? null : cond.id)}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full border-[1.5px] text-[0.8rem]"
                      style={{
                        fontFamily: "var(--wr-mono)",
                        borderColor: "var(--wr-forest)",
                        background: hasAnswer(cond.id) ? "var(--wr-forest)" : "transparent",
                        color: hasAnswer(cond.id) ? "#fff" : "var(--wr-forest)",
                      }}
                    >
                      {cond.id}
                    </span>
                    <span className="min-w-0 flex-1 text-[1.05rem] font-medium leading-snug">{cond.title}</span>
                    {hasAnswer(cond.id) ? <span className="sr-only">You have written an answer.</span> : null}
                    {addon ? <Chip tone="river">A thing to consider</Chip> : null}
                  </button>
                </h3>
                {isOpen ? (
                  <div id={panel} className="flex flex-col gap-3 px-3.5 pb-4">
                    <div>
                      <p className="m-0">{cond.line}</p>
                      <p className="wr-hint m-0 mt-1">{cond.source}</p>
                    </div>
                    <TextArea
                      className="!mt-0"
                      label={cond.question}
                      rows={4}
                      maxLength={LIMITS.answer}
                      value={drafts[cond.id] ?? ""}
                      onChange={(e) => write(cond.id, e.target.value)}
                    />
                    {reflections ? (
                      <div>
                        <p className="wr-label m-0 mb-2">Read side by side</p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {([seat, other(seat)] as Seat[]).map((s) => (
                            <section key={s} aria-label={`${cap(who(plan, s).call)}'s words`} className="rounded-lg border p-3" style={{ borderColor: "var(--wr-line-strong)", background: "var(--wr-card)" }}>
                              <h4 className="wr-label m-0 mb-1">{cap(who(plan, s).call)}</h4>
                              <p className="m-0 whitespace-pre-wrap">{reflections[s].answers[cond.id] || "Nothing written here."}</p>
                            </section>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {addon && cond.consider ? (
                      <Card tone="river" as="section" aria-label={addon.title}>
                        <AddonBlock addon={addon} checked={!!addons[cond.consider]} onToggle={keep(cond.consider)} disabled={busy} keepLabel={keepLabel} />
                      </Card>
                    ) : null}
                  </div>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ol>

      <section className="mt-8" aria-labelledby="cond-share">
        <h2 id="cond-share" className="sr-only">
          Sharing
        </h2>
        <p className="m-0" role="status">
          {standing}
        </p>
        <ButtonRow>
          <Button size="large" disabled={busy || Object.keys(answers).length === 0} onClick={() => void act({ step: "reflect.share", answers })}>
            {iShared ? "Share your latest words" : "Share with your beloved"}
          </Button>
          {iShared ? (
            <Button variant="outline" disabled={busy} onClick={() => void act({ step: "reflect.unshare" })}>
              Take mine back
            </Button>
          ) : null}
        </ButtonRow>
        <p className="mt-3 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          When you both share, you read each other side by side. There is no score.
        </p>
        {error ? <p className="wr-error">{TROUBLE[error]}</p> : null}
      </section>

      <section className="mt-10" aria-labelledby="cond-more">
        <h2 id="cond-more" className="m-0 text-2xl font-medium">
          More from the books, if they call to you
        </h2>
        <ul className="m-0 mt-4 flex list-none flex-col gap-2.5 p-0">
          {moreIds.map((id) => {
            const addon = ADDONS[id];
            if (!addon) return null;
            const isOpen = more.has(id);
            const panel = `more-${id}`;
            return (
              <li key={id}>
                <Card tone={isOpen ? "selected" : "plain"} className="!p-0">
                  <h3 className="m-0">
                    <button
                      type="button"
                      className="flex min-h-[52px] w-full items-center gap-3 rounded-[inherit] bg-transparent px-3.5 py-2 text-left"
                      style={{ font: "inherit", color: "inherit", cursor: "pointer", border: 0 }}
                      aria-expanded={isOpen}
                      aria-controls={panel}
                      onClick={() =>
                        setMore((s) => {
                          const n = new Set(s);
                          if (n.has(id)) n.delete(id);
                          else n.add(id);
                          return n;
                        })
                      }
                    >
                      <span className="flex-1 text-[1.05rem] font-medium leading-snug">{addon.title}</span>
                      {addons[id] ? <Chip tone="forest">Kept</Chip> : null}
                    </button>
                  </h3>
                  {isOpen ? (
                    <div id={panel} className="px-3.5 pb-4">
                      <AddonBlock
                        addon={addon}
                        checked={!!addons[id]}
                        onToggle={keep(id)}
                        disabled={busy}
                        keepLabel={keepLabel}
                        extra={
                          id === "kin" ? (
                            <dl className="m-0 flex flex-col gap-4">
                              {[KIN_WORDS.toChild, KIN_WORDS.fromChild, KIN_WORDS.fromParent].map((k) => (
                                <div key={k.who}>
                                  <dt className="wr-label">{k.who}</dt>
                                  <dd className="m-0">
                                    <Hand>{k.words}</Hand>
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          ) : id === "first-night" ? (
                            <Tellings />
                          ) : id === "remembrance" ? (
                            <p className="m-0 font-medium">{REMEMBRANCE.law}</p>
                          ) : null
                        }
                      />
                    </div>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      </section>
    </Page>
  );
}
