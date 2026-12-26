/*
 * One writing, on one sheet of paper: title, cover, words. Then where to go
 * with it: the original, a friend, another piece, a letter. The text is read
 * by lib/blogHeadings.ts into plain pieces and drawn here as React nodes,
 * never as raw HTML. Rye's voice. No em-dashes.
 */

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Link2, Send } from "lucide-react";
import { SITE, metaFor } from "@shared/pageMeta";
import { Clearing, Film, JournalCard, JournalPage, Plate } from "@/components/journal/Journal";
import ReadingTrail from "@/components/journal/ReadingTrail";
import LetterForm from "@/components/LetterForm";
import { getBlogPostBySlug, getReadingTime, type BlogPost as Post } from "@/data/blogPosts";
import { readNext, sourceName, topics, writtenBy, type BlogIndexEntry } from "@/data/blogIndex";
import { cover, hasTornEdge, thumbClass } from "@/data/covers";
import { inline, opensAlike, readPiece, saysMore, typeset, type Inline, type Piece } from "@/lib/blogHeadings";
import NotFound from "@/pages/NotFound";
import "@/styles/writings.css";

// the short month keeps topic, date and minutes on one line of a phone
const dayOf = (d: string) => new Date(d).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });
const shortDate = (d: string) => new Date(d).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "short" });

/* ---------- the words ---------- */

/** Bold, slanted and linked words as React nodes: the one place a piece's inline marks are drawn. */
function draw(parts: Inline[]): ReactNode {
  return parts.map((p, i) => {
    if (p.kind === "text") return <Fragment key={i}>{p.text}</Fragment>;
    if (p.kind === "br") return <br key={i} />;
    if (p.kind !== "link") {
      const Mark = p.kind;
      return <Mark key={i}>{draw(p.children)}</Mark>;
    }
    return (
      <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">
        {draw(p.children)}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  });
}
const words = (text: string) => draw(inline(typeset(text)));

/* YouTube keeps no full-size still of this film: asking for one is a 404 in every reader's console */
const STILL: Record<string, "sd"> = { A4wkSnXnNdU: "sd" };

function drawPiece(p: Piece, i: number, post: Post, before?: Piece): ReactNode {
  switch (p.kind) {
    case "heading": {
      const Heading = `h${p.level}` as "h2" | "h3";
      // two headings in a row are two parts, the first with no words of its own: the second keeps its full distance
      const apart = before?.kind === "heading" && before.level >= p.level;
      const look = [p.look === "bold" && "wt-h-bold", apart && "!mt-[1.7em]"].filter(Boolean).join(" ");
      return (
        <Heading key={i} id={p.id} className={look || undefined}>
          {words(p.text)}
        </Heading>
      );
    }
    case "para":
      // a line of ours: about the whole copy at its start (with the file it speaks of), or where a picture is missing
      if (p.opens === "note") {
        return (
          <p key={i} className="wt-note">
            {words(p.text)}{" "}
            {post.note && i === 0 && (
              <a href={post.note.href} target="_blank" rel="noopener noreferrer">
                {post.note.label}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </p>
        );
      }
      if (p.opens === "cap" && /^[A-Za-z]['\u2019]/.test(p.text)) {
        const text = typeset(p.text);
        return (
          <p key={i}>
            <span className="wt-cap">{text[0]}</span>
            {draw(inline(text.slice(1)))}
          </p>
        );
      }
      return (
        <p key={i} className={p.opens === "cap" ? "has-cap" : p.opens === "line" ? "wt-opens" : undefined}>
          {words(p.text)}
        </p>
      );
    case "quote":
      return (
        <blockquote key={i}>
          {p.paras.map((t, n) => (
            <p key={n}>{words(t)}</p>
          ))}
          {p.by && <footer>{words(p.by)}</footer>}
        </blockquote>
      );
    case "list": {
      const items = p.items.map((t, n) => <li key={n}>{words(t)}</li>);
      return p.ordered ? (
        <ol key={i} start={p.start}>
          {items}
        </ol>
      ) : (
        <ul key={i}>{items}</ul>
      );
    }
    case "table":
      return (
        <div key={i} className="wt-table">
          {/* the first cell names its row: his chart has no line of headings above it. On a phone the name stands over the row's
              other cells, so nothing has to be pushed sideways; the roles are said again because some browsers forget them there */}
          <table role="table">
            <tbody role="rowgroup">
              {p.rows.map((row, r) => (
                <tr key={r} role="row" className="max-sm:grid max-sm:grid-cols-[2fr_3fr]">
                  {row.map((cell, c) =>
                    c === 0 ? (
                      <th key={c} scope="row" role="rowheader" className="!pl-0 font-semibold sm:whitespace-nowrap max-sm:col-span-full max-sm:!border-b-0 max-sm:!pb-0">
                        {words(cell)}
                      </th>
                    ) : (
                      <td key={c} role="cell" className="last:!pr-0 max-sm:nth-2:!pl-0">
                        {words(cell)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "film":
      return (
        <Fragment key={i}>
          <Film id={p.id} title={typeset(p.caption ?? post.title)} still={STILL[p.id] ?? "max"} />
          <p className="wt-on-paper">{`https://www.youtube.com/watch?v=${p.id}`}</p>
        </Fragment>
      );
    case "pause":
      return <hr key={i} className="fj-sprig" />;
  }
}

/* ---------- after the words ---------- */

/** Send it on: the device's own share sheet where there is one, else the link, copied and ready to paste. */
function ShareRow({ post }: { post: Post }) {
  const link = `${SITE}/blog/${post.slug}`;
  const [said, setSaid] = useState<"" | "copied" | "friend" | "no">("");
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async (then: "copied" | "friend") => {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(link);
      setSaid(then);
      timer.current = window.setTimeout(() => setSaid(""), then === "friend" ? 8000 : 4000);
    } catch {
      // the address stays on the page until the next press: selecting it by hand takes a while
      setSaid("no");
    }
  };
  const send = async () => {
    if (!navigator.share) return copy("friend");
    try {
      await navigator.share({ title: post.title, url: link });
    } catch (e) {
      // closing the sheet is an answer too; anything else means it never opened
      if ((e as Error)?.name !== "AbortError") await copy("friend");
    }
  };

  return (
    <div className="wt-share">
      <button type="button" className="mpe-btn mpe-btn-ghost" onClick={send}>
        <Send className="w-4 h-4" aria-hidden="true" />
        Send this to a friend
      </button>
      <button type="button" className="mpe-btn mpe-btn-ghost" onClick={() => copy("copied")}>
        {said === "copied" ? <Check className="w-4 h-4" aria-hidden="true" /> : <Link2 className="w-4 h-4" aria-hidden="true" />}
        {said === "copied" ? "Copied" : "Copy the link"}
      </button>
      <p role="status" className={said === "friend" || said === "no" ? "wt-share-said" : "sr-only"}>
        {said === "copied" && "The link is copied."}
        {said === "friend" && "The link is copied. Paste it to your friend."}
        {said === "no" && "Your browser didn't let me copy it. Here it is:"}
      </p>
      {said === "no" && <input className="wt-share-link" readOnly value={link} aria-label="The link to this piece" onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}

/** the LinkedIn post id in a post's source url, if it has one */
const activityId = (url: string) => url.match(/activity-(\d+)/)?.[1];

/** The post as it stands on LinkedIn. Nothing is asked of LinkedIn until a reader presses the button. */
function LinkedInPost({ post }: { post: Post }) {
  const [shown, setShown] = useState(false);
  const id = activityId(post.sourceUrl);
  return (
    <div className="wt-linkedin">
      <p>First posted on LinkedIn.</p>
      <div>
        <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo">
          Read it there
          <span className="sr-only">, on LinkedIn (opens in a new tab)</span>
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </a>
        {id && (
          <button type="button" className="wt-quiet" aria-expanded={shown} onClick={() => setShown(!shown)}>
            {shown ? "Hide it again" : "Show it here"}
          </button>
        )}
      </div>
      {id && !shown && <p className="wt-linkedin-tells">Showing it tells LinkedIn you were here.</p>}
      {shown && <iframe src={`https://www.linkedin.com/embed/feed/update/urn:li:activity:${id}`} title={`${post.title}, on LinkedIn`} height={560} allowFullScreen />}
    </div>
  );
}

/* A line of ours after one piece: what has changed since he wrote it. */
const SINCE: Record<string, ReactNode> = {
  "governance-without-hierarchy": (
    <>
      The Hypha Handbook's words are kept as they stood, without the notes to its editors. The app has moved since, so the first address inside it no longer opens. You'll find Hypha at{" "}
      <a href="https://hypha.earth" target="_blank" rel="noopener noreferrer">
        hypha.earth
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      .
    </>
  ),
};

type Door = { eyebrow: string; title: string; line: string; way: { href: string; label: string }; also?: { href: string; label: string } };

/* One door out of the archive, only where the piece truly leads there. */
const DOORS: Record<string, Door> = {
  "kins-domain-life-trajectory": {
    eyebrow: "Where this led",
    title: "This story became Space of Love.",
    line: "A place to design the land you'll love for life, and marry it. You can plan yours now.",
    way: { href: "/space", label: "Open Space of Love" },
    also: { href: "/anastasia", label: "Who Anastasia is" },
  },
  "greatest-gift": {
    eyebrow: "Where this led",
    title: "You can plan a space of love.",
    line: "Design a piece of land you'll love for life, on your own or with the person you love.",
    way: { href: "/space", label: "Open Space of Love" },
  },
  "neighbourgood-blueprint": {
    eyebrow: "Where this led",
    title: "Spend a day in one.",
    line: "I wrote an illustrated day inside a ReGen NeighborGood, to read or to read aloud. It's free.",
    way: { href: "/book/neighborgood", label: "Read the free book" },
    also: { href: "/games", label: "See the games in play" },
  },
  "governance-without-hierarchy": {
    eyebrow: "On stage",
    title: "I give this as a talk too.",
    line: "How to make collective decisions that actually work, for your team, village or movement.",
    way: { href: "/speaking", label: "Bring me to your stage" },
  },
  "designing-crypto-regenerative-lens": {
    eyebrow: "On stage",
    title: "I give this as a talk too.",
    line: "What 15 years in crypto taught me about building money that serves life.",
    way: { href: "/speaking", label: "Bring me to your stage" },
  },
};

function NextCard({ piece, large = false }: { piece: BlogIndexEntry; large?: boolean }) {
  return (
    <Link href={`/blog/${piece.slug}`} className={`wt-next${large ? " is-large" : ""}`}>
      {piece.image && (
        <div className={thumbClass(piece.image)}>
          <img {...cover(piece.image)} sizes={large ? "(min-width: 860px) 460px, 86vw" : "(min-width: 860px) 190px, 165px"} alt="" loading="lazy" decoding="async" />
        </div>
      )}
      <div className="wt-next-words">
        <h3 className="wt-row-title">{typeset(piece.title)}</h3>
        {large && <p className="wt-row-lead">{typeset(piece.excerpt)}</p>}
        <p className="wt-meta">
          <span>{shortDate(piece.date)}</span>
          <span>{piece.minutes} min</span>
          {piece.with && <span className="!whitespace-normal">with {piece.with}</span>}
        </p>
      </div>
    </Link>
  );
}

function Writing({ post }: { post: Post }) {
  const text = useRef<HTMLDivElement>(null);
  const pieces = useMemo(() => readPiece(post.content, post.title, !!post.note), [post]);
  const minutes = getReadingTime(post.content);
  const [first, ...others] = readNext(post.slug);
  const door = DOORS[post.slug];
  const original = post.sourceUrl ? sourceName[post.source] : null;
  // one line under the title is enough: his own first subtitle where it adds something, else the lead, unless the text itself starts with it
  const subtitle = post.subtitle && saysMore(post.subtitle, post.title) ? post.subtitle : null;
  const lead = !subtitle && !opensAlike(post.excerpt, post.content) ? post.excerpt : null;

  return (
    <>
      <ReadingTrail of={text} minutes={minutes} />
      <JournalPage className="wt">
        <article className="ex-card wt-sheet">
          <span className="jr-tape" aria-hidden="true" />
          <header className="wt-head">
            <Link href="/blog" className="mpe-link mpe-link-solo wt-back">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              All the writings
            </Link>
            <p className="wt-meta">
              <span>{topics[post.category].label}</span>
              <time dateTime={post.date}>{dayOf(post.date)}</time>
              <span>{minutes} min</span>
            </p>
            <p className="wt-on-paper">By {writtenBy(post)}</p>
            <h1 className="mpe-display wt-h1">{typeset(post.title)}</h1>
            {subtitle && <p className="wt-subtitle">{typeset(subtitle)}</p>}
            {lead && <p className="mpe-serif-italic wt-lede">{typeset(lead)}</p>}
            {post.with && (
              <p className="wt-credit">
                I wrote this with {post.with}, who posted it on {original}.
              </p>
            )}
          </header>

          {post.image && <Plate {...cover(post.image)} sizes="(min-width: 860px) 730px, 92vw" alt={post.imageAlt ?? ""} eager className={`wt-plate${hasTornEdge(post.image) ? " is-torn" : ""}`} />}

          <div className="fj-prose" ref={text}>
            {pieces.map((p, i) => drawPiece(p, i, post, pieces[i - 1]))}
            {post.cut && (
              <p className="wt-cut">
                My copy stops here.{" "}
                <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">
                  The rest is on {original}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                , for its members.
              </p>
            )}
          </div>

          <div className="wt-after">
            {SINCE[post.slug] && <p className="wt-since">{SINCE[post.slug]}</p>}
            <ShareRow key={`share-${post.slug}`} post={post} />
            {post.source === "linkedin" && <LinkedInPost key={post.slug} post={post} />}
            {original && post.source !== "linkedin" && !post.cut && (
              <p className="wt-original">
                <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo">
                  Read the original on {original}
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </p>
            )}
            <div className="wt-by">
              <span className="wt-by-face">
                <img src="/images/rye-portrait.webp" alt="" width={480} height={893} loading="lazy" decoding="async" />
              </span>
              <p>
                <strong>Rye (Rieki) Cordon</strong>
                Game designer for real-life regenerative villages, and father.{post.with && ` ${post.with} wrote this one with me.`}
                <Link href="/games" className="mpe-link mpe-link-solo">
                  See the games in play
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </p>
            </div>
          </div>
        </article>

        {door && (
          <JournalCard side="right" width={600} className="wt-door" eyebrow={door.eyebrow} title={door.title}>
            <div className="jr-body">
              <p>{door.line}</p>
            </div>
            <div className="jr-actions">
              <Link href={door.way.href} className="mpe-btn mpe-btn-gold">
                {door.way.label}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              {door.also && (
                <Link href={door.also.href} className="mpe-link mpe-link-solo">
                  {door.also.label}
                </Link>
              )}
            </div>
          </JournalCard>
        )}

        <Clearing />

        <section className="ex-card jr-card ex-center wt-more" aria-labelledby="wt-more">
          <h2 id="wt-more" className="mpe-display jr-h2">Read next</h2>
          <div className="wt-nexts">
            <NextCard piece={first} large />
            {others.map((p) => (
              <NextCard key={p.slug} piece={p} />
            ))}
          </div>
        </section>

        <section className="ex-card jr-card ex-left wt-letters" aria-labelledby="wt-letters">
          <h2 id="wt-letters" className="mpe-display jr-h2">Want more like this?</h2>
          <div className="jr-body">
            <p>I only write when I have something worth sharing.</p>
          </div>
          <LetterForm />
        </section>
      </JournalPage>
    </>
  );
}

export default function BlogPost() {
  const { slug = "" } = useParams<{ slug: string }>();
  const post = getBlogPostBySlug(slug);

  // in-app arrivals get the post's own title (a direct load gets it from the server)
  useEffect(() => {
    document.title = metaFor(post ? `/blog/${slug}` : "/__not-found__", { blogPost: getBlogPostBySlug }).title;
  }, [post, slug]);

  if (!post) {
    return (
      <NotFound
        eyebrow="Writings · 404"
        title={
          <>
            That writing <span className="mpe-gold-text">wandered off.</span>
          </>
        }
        line="All the others are where they belong."
        way={{ href: "/blog", label: "Back to the writings" }}
      />
    );
  }
  return <Writing post={post} />;
}
