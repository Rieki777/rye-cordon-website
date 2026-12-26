/*
 * Writings: the contents page of a journal. The newest essay on the cover,
 * then every piece in one list, year by year, newest first, along a dotted
 * trail that runs back to where it started. Reads data/blogIndex.ts only: the
 * texts themselves load with the piece. Rye's voice. No em-dashes.
 */

import { Link, useLocation, useSearch } from "wouter";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Clearing, Eyebrow, JournalCard, JournalHead, JournalPage } from "@/components/journal/Journal";
import LetterForm from "@/components/LetterForm";
import { newestFirst, topics, type BlogIndexEntry, type Topic } from "@/data/blogIndex";
import { cover, thumbClass } from "@/data/covers";
import { typeset } from "@/lib/blogHeadings";
import "@/styles/writings.css";

const LINKEDIN = "https://www.linkedin.com/in/rieki-cordon777/recent-activity/all/";

const TOPICS = Object.keys(topics) as Topic[];
const count = (t: Topic) => newestFirst.filter((p) => p.category === t).length;
const FILTERS: { key: Topic | null; label: string; n: number }[] = [
  { key: null, label: "All", n: newestFirst.length },
  ...TOPICS.map((key) => ({ key, label: topics[key].label, n: count(key) })),
];

const newest = newestFirst[0];
const firstYear = newestFirst[newestFirst.length - 1].date.slice(0, 4);
const month = (date: string) => new Date(date).toLocaleDateString("en-US", { timeZone: "UTC", month: "long" });

/** the pieces under their years, both newest first */
function byYear(list: BlogIndexEntry[]) {
  const years: { year: string; pieces: BlogIndexEntry[] }[] = [];
  for (const p of list) {
    const year = p.date.slice(0, 4);
    const last = years[years.length - 1];
    if (last?.year === year) last.pieces.push(p);
    else years.push({ year, pieces: [p] });
  }
  return years;
}

function Row({ piece }: { piece: BlogIndexEntry }) {
  return (
    <li>
      <Link href={`/blog/${piece.slug}`} className="wt-row">
        {piece.image && (
          <div className={thumbClass(piece.image)}>
            <img {...cover(piece.image)} sizes="(min-width: 860px) 200px, 165px" alt="" loading="lazy" decoding="async" />
          </div>
        )}
        <div className="wt-row-words">
          <h3 className="wt-row-title">{typeset(piece.title)}</h3>
          <p className="wt-row-lead">{typeset(piece.excerpt)}</p>
          <p className="wt-meta">
            <span>{month(piece.date)}</span>
            <span>{piece.minutes} min</span>
            {/* the one fact that may take two lines: a whole name is wider than the row of a small phone */}
            {piece.with && <span className="!whitespace-normal">with {piece.with}</span>}
            <span className="wt-topic">{topics[piece.category].label}</span>
            {piece.source === "linkedin" && <span className="wt-short">Short note</span>}
          </p>
        </div>
      </Link>
    </li>
  );
}

export default function Blog() {
  const [, go] = useLocation();
  const asked = new URLSearchParams(useSearch()).get("topic");
  const topic = TOPICS.find((t) => t === asked) ?? null;
  const list = topic ? newestFirst.filter((p) => p.category === topic) : newestFirst;
  const years = byYear(list);

  return (
    <JournalPage className="wt">
      <JournalHead
        className="wt-title"
        eyebrow={`Writings · ${firstYear} to now`}
        title={
          <>
            A decade of <span className="mpe-gold-text">thinking in public.</span>
          </>
        }
        lede="Essays and short notes on regenerative economics, village design, governance and health."
      >
        <p className="wt-follow">
          <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo">
            Follow on LinkedIn
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <a href="/feed.xml" className="mpe-link mpe-link-solo">
            RSS feed
          </a>
        </p>
      </JournalHead>

      <section className="ex-card jr-card ex-center wt-lead" aria-labelledby="wt-newest">
        {newest.image && (
          <div className="jr-plate wt-lead-pic">
            <img {...cover(newest.image)} sizes="(min-width: 860px) 560px, 92vw" alt="" decoding="sync" fetchPriority="high" />
          </div>
        )}
        <div className="wt-lead-words">
          <Eyebrow>The newest</Eyebrow>
          <h2 id="wt-newest" className="mpe-display wt-lead-title">
            <Link href={`/blog/${newest.slug}`} className="wt-cover-link">
              {typeset(newest.title)}
            </Link>
          </h2>
          <p className="mpe-serif-italic wt-lead-line">{typeset(newest.excerpt)}</p>
          <p className="wt-lead-go" aria-hidden="true">
            Read it, {newest.minutes} min
            <ArrowRight className="w-4 h-4" />
          </p>
        </div>
      </section>

      <Clearing />

      <JournalCard width={1100} className="wt-shelf" aria-label="Every piece, newest first">
        <div className="wt-filter" role="group" aria-label="Show one topic">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              aria-pressed={topic === f.key}
              // the topic lives in the address, so Back from a piece finds the same list
              onClick={() => go(f.key ? `/blog?topic=${f.key}` : "/blog", { replace: true })}
            >
              {f.label} <span>{f.n}</span>
            </button>
          ))}
        </div>
        <p className="wt-key">
          <span className="wt-short">Short note</span> A few minutes, first posted on LinkedIn.
        </p>
        <p className="sr-only" role="status">
          {topic ? `${list.length} ${list.length === 1 ? "piece" : "pieces"} on ${topics[topic].label.toLowerCase()}` : `All ${list.length} pieces`}
        </p>

        <div className="wt-years" key={topic ?? "all"}>
          {years.map(({ year, pieces }) => (
            <section key={year} className="wt-year" aria-labelledby={`y${year}`}>
              <div className="wt-year-side">
                <h2 id={`y${year}`} className="wt-year-n">
                  {year}
                </h2>
                <span className="wt-trail" aria-hidden="true" />
              </div>
              <ol className="wt-rows">
                {pieces.map((p) => (
                  <Row key={p.slug} piece={p} />
                ))}
              </ol>
            </section>
          ))}
          {!topic && <p className="jr-hand wt-start">this is where it started</p>}
        </div>
      </JournalCard>

      <JournalCard side="right" width={680} className="wt-letters" eyebrow="By letter" title="Get the next one in your inbox.">
        <div className="jr-body">
          <p>I only write when I have something worth sharing.</p>
        </div>
        <LetterForm />
        <p className="wt-door-line">
          Want to talk about any of this?{" "}
          <Link href="/speaking" className="mpe-link">
            Bring me to your stage
          </Link>{" "}
          or{" "}
          <Link href="/contact" className="mpe-link">
            write to me
          </Link>
          .
        </p>
      </JournalCard>
    </JournalPage>
  );
}
