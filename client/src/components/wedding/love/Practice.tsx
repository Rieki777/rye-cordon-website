/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What to do with it (lane 6a): the practical side of the charts, one topic at
 * a time (a clear yes, asking each other, deciding about the land, what you
 * carry, when tired, this week), with a card for you, for your partner and for
 * the two of you. "This week" is a small deck to shuffle through. Every word
 * comes from shared/wedding/love/facts.ts, so it is this chart's and nobody
 * else's.
 */

import { useState, type KeyboardEvent } from "react";
import { PRACTICE_TOPICS, type AppTie, type PairFacts, type PracticeKey, type PracticePoint } from "@shared/wedding/love/facts";
import { CHARTS } from "@shared/wedding/love/copy";

function Tie({ tie }: { tie: AppTie }) {
  if (tie.kind === "condition")
    return (
      <p className="lv-tie">
        {CHARTS.tieCondition(tie.id, tie.title)} <em>{tie.question}</em>
      </p>
    );
  return <p className="lv-tie">{tie.kind === "meeting" ? CHARTS.tieMeeting : CHARTS.tieDesign}</p>;
}

function Point({ who, p }: { who: string; p: PracticePoint }) {
  return (
    <div className="lv-card lv-point" data-practice={p.key}>
      <p className="lv-eyebrow">{who}</p>
      <p className="m-0">{p.text}</p>
      {p.tie ? <Tie tie={p.tie} /> : null}
    </div>
  );
}

export function PracticeView({ facts, theirName }: { facts: PairFacts; theirName: string }) {
  const [topic, setTopic] = useState<PracticeKey>("yes");
  const [n, setN] = useState(0);
  const you = facts.people.find((p) => p.who === "you");
  const them = facts.people.find((p) => p.who === "them");
  const t = facts.together;
  const topics = PRACTICE_TOPICS.filter((x) => x.key !== "land" || t || you?.practice.some((p) => p.key === "land"));

  const point = (list: PracticePoint[] | undefined, key: PracticeKey) => list?.find((p) => p.key === key);
  const deck = [...(t?.tries ?? []), ...(you?.tries ?? [])].filter((x, i, xs) => xs.indexOf(x) === i);

  const onKey = (e: KeyboardEvent, i: number) => {
    // as the design stage's tabs: the arrows step round, Home and End go to the first and the last
    const n = topics.length;
    const to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    const next = topics[to];
    setTopic(next.key);
    document.getElementById(`lv-topic-${next.key}`)?.focus();
  };

  const cards: { who: string; p: PracticePoint }[] = [];
  if (topic !== "try") {
    const mine = point(you?.practice, topic);
    if (mine) cards.push({ who: CHARTS.whose.mine, p: mine });
    const theirs = point(them?.practice, topic);
    if (theirs) cards.push({ who: theirName, p: theirs });
    // a clear yes and asking are each person's own; the two of you get the land, what you carry and when tired
    const ours = topic === "yes" || topic === "ask" ? undefined : point(t?.practice, topic);
    if (ours) cards.push({ who: CHARTS.bothOfYou, p: ours });
    if (topic === "yes" && t) cards.push({ who: CHARTS.bothOfYou, p: { key: "yes", text: CHARTS.yesTogether, tie: point(t.practice, "yes")?.tie } });
  }

  return (
    <div className="lv-practice" data-love-practice>
      <p className="lv-lead">{t ? CHARTS.practiceLead : CHARTS.practiceLeadSolo}</p>
      <div className="lv-tabs lv-topics" role="tablist" aria-label={CHARTS.practiceTitle}>
        {topics.map((x, i) => (
          <button
            key={x.key}
            id={`lv-topic-${x.key}`}
            type="button"
            role="tab"
            aria-selected={topic === x.key}
            tabIndex={topic === x.key ? 0 : -1}
            className="lv-tab"
            onClick={() => setTopic(x.key)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-labelledby={`lv-topic-${topic}`} className="lv-points">
        {topic === "try" ? (
          deck.length ? (
            <div className="lv-card lv-deck" data-practice="try">
              <p className="lv-eyebrow">{CHARTS.ideaOf(n % deck.length + 1, deck.length)}</p>
              <p className="lv-deck-text" aria-live="polite">
                {deck[n % deck.length]}
              </p>
              <button type="button" className="lv-btn" onClick={() => setN((x) => x + 1)} data-shuffle>
                {CHARTS.another}
              </button>
            </div>
          ) : (
            <p className="lv-hint">{CHARTS.noTries}</p>
          )
        ) : (
          cards.map((c, i) => <Point key={i} who={c.who} p={c.p} />)
        )}
      </div>
    </div>
  );
}
