import type React from "react";
/*
 * The reader. One spread at a time, the page light graded to that spread's
 * hour so reading the book walks you through a day. Keyboard: left/right
 * arrows turn pages. Free to read; the PDF download is the only email gate.
 */

import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, BookOpen, List, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getEdition } from "@/data/books";
import { focusNew } from "@/lib/focusNew";
import { metaFor } from "@shared/pageMeta";
import { daypartForHour } from "@/hooks/useDaypart";
import { bookSrcSet } from "@/lib/bookImage";

/* Tint per daypart, matching the site's Day Arc. */
const TINTS: Record<string, { sky: string; ground: string; strength: number }> = {
  night: { sky: "28, 42, 105", ground: "12, 18, 48", strength: 0.5 },
  dawn: { sky: "240, 170, 150", ground: "150, 120, 130", strength: 0.28 },
  morning: { sky: "210, 190, 120", ground: "150, 170, 120", strength: 0.18 },
  midday: { sky: "225, 210, 160", ground: "170, 180, 150", strength: 0.12 },
  golden: { sky: "240, 185, 120", ground: "180, 130, 90", strength: 0.26 },
  dusk: { sky: "160, 105, 165", ground: "58, 42, 92", strength: 0.4 },
};

/* Spreads without an explicit hour inherit the arc by their position. */
function tintForSpread(hour: string | null, index: number, total: number) {
  if (hour) {
    return TINTS[daypartForHour(parseInt(hour.slice(0, 2), 10))];
  }
  const progress = total > 1 ? index / (total - 1) : 0;
  const order = ["dawn", "morning", "midday", "golden", "dusk", "night"];
  return TINTS[order[Math.min(order.length - 1, Math.floor(progress * order.length))]];
}

/* a paragraph of the book: [text](url) becomes a link, "1. … 2. …" and "• …" lists break onto their own lines */
function BookText({ text }: { text: string }) {
  const lines = text
    .split(/\s(?=(?:\d{1,2}\. [A-Z])|(?:• ))/)
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    <>
      {lines.map((line, li) => {
        const parts: React.ReactNode[] = [];
        let last = 0;
        const re = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(line))) {
          parts.push(line.slice(last, m.index));
          parts.push(
            <a key={m.index} href={m[2]} target="_blank" rel="noopener noreferrer" className="underline text-emerald-deep hover:text-gold-warm">
              {m[1]}
            </a>,
          );
          last = m.index + m[0].length;
        }
        parts.push(line.slice(last));
        return (
          <span key={li} className={li ? "block mt-2" : undefined}>
            {parts}
          </span>
        );
      })}
    </>
  );
}

export default function BookReader() {
  const params = useParams<{ slug: string }>();
  const edition = getEdition(params.slug ?? "");
  const [page, setPage] = useState(0);
  const [showContents, setShowContents] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const total = edition?.spreads.length ?? 0;

  const go = (next: number) => {
    if (next < 0 || next >= total) return;
    setPage(next);
    setShowContents(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    topRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    focusNew("[data-spread-title]");
  };
  // the arrow keys turn pages the same way the buttons do: to the top, focus on the new heading
  const keys = useRef({ go, page });
  keys.current = { go, page };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowContents(false);
      // never while someone is typing (the footer's email box) or using a shortcut
      const t = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === "ArrowRight") keys.current.go(keys.current.page + 1);
      if (e.key === "ArrowLeft") keys.current.go(keys.current.page - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // in-app arrivals get the edition's own title (a direct load gets it from the server)
  useEffect(() => {
    document.title = metaFor(edition ? `/book/${params.slug}` : "/__not-found__", { bookEdition: getEdition }).title;
  }, [edition, params.slug]);

  if (!edition || edition.status !== "published") {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 bg-background">
        <div className="text-center max-w-md">
          <BookOpen className="w-10 h-10 text-gold-warm mx-auto mb-4" />
          <h1
            className="text-2xl text-emerald-deep mb-3"
            style={{ fontFamily: "'DM Serif Display', serif" }}
          >
            {edition ? "Not on the shelf yet" : "That is not a book here"}
          </h1>
          <p className="text-foreground/70 mb-6">
            {edition
              ? "This edition is not available to read here right now."
              : "There is no book at this address. The shelf has the ones you can read."}
          </p>
          <Link href="/book">
            <Button className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream">
              Back to the books
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const spread = edition.spreads[page];
  const tint = tintForSpread(spread.hour, page, total);
  const progress = ((page + 1) / total) * 100;

  return (
    <div ref={topRef} className="relative min-h-screen bg-background">
      {/* Hour light for this spread */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none day-arc-fade"
        style={{
          zIndex: 0,
          background: `radial-gradient(120% 80% at 50% 0%, rgba(${tint.sky}, ${tint.strength * 0.5}) 0%, transparent 65%), linear-gradient(to top, rgba(${tint.ground}, ${tint.strength * 0.35}) 0%, transparent 45%)`,
        }}
      />

      {/* Reading progress */}
      <div className="fixed top-0 left-0 right-0 h-1 z-40 bg-emerald-deep/10">
        <motion.div
          className="h-full bg-gold-warm"
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.4, ease: "easeOut" }}
        />
      </div>

      <div className="relative z-10 container max-w-3xl pt-24 pb-32 md:pt-28">
        {/* Header row */}
        {/* Tap targets sized for thumbs: min 44px high on touch. */}
        <div className="flex items-center justify-between gap-4 mb-6 md:mb-8 -mx-2">
          <Link
            href="/book"
            className="inline-flex items-center gap-1.5 px-2 py-3 min-h-[44px] rounded-lg text-emerald-deep hover:text-gold-warm hover:bg-emerald-deep/5 transition-colors text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" />
            All books
          </Link>
          <button
            type="button"
            onClick={() => setShowContents((s) => !s)}
            aria-expanded={showContents}
            className="inline-flex items-center gap-1.5 px-2 py-3 min-h-[44px] rounded-lg text-emerald-deep hover:text-gold-warm hover:bg-emerald-deep/5 transition-colors text-sm font-medium"
          >
            <List className="w-4 h-4" />
            Contents
          </button>
        </div>

        {/* Contents drawer */}
        <AnimatePresence>
          {showContents && (
            <motion.nav
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden mb-8"
              aria-label="Table of contents"
            >
              <div className="bg-white/85 backdrop-blur-sm rounded-2xl p-4 md:p-5 shadow-lg">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-gold-warm text-xs uppercase tracking-[0.18em] font-semibold">
                    Contents
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowContents(false)}
                    aria-label="Close contents"
                    className="text-foreground/40 hover:text-foreground/70"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <ol className="space-y-1">
                  {edition.spreads.map((s, i) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => go(i)}
                        className={`w-full text-left px-3 py-3 min-h-[44px] rounded-lg text-sm transition-colors ${
                          i === page
                            ? "bg-sage-light text-emerald-deep font-semibold"
                            : "text-foreground/75 hover:bg-sage-light/50"
                        }`}
                      >
                        <span className="text-gold-warm mr-2">{i + 1}</span>
                        {s.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            </motion.nav>
          )}
        </AnimatePresence>

        {/* The spread */}
        <AnimatePresence mode="wait">
          <motion.article
            key={spread.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
          >
            {spread.image && (
              <img
                src={spread.image}
                srcSet={bookSrcSet(spread.image)}
                sizes="(max-width: 860px) 94vw, 820px"
                alt={spread.title}
                className="w-full h-auto rounded-2xl shadow-2xl mb-8"
                loading={page === 0 ? "eager" : "lazy"}
              />
            )}

            <p className="text-[#8a5a1c] text-xs uppercase tracking-[0.2em] font-semibold mb-2">
              {edition.volume} · {page + 1} of {total}
            </p>
            <h1
              data-spread-title
              tabIndex={-1}
              className="text-3xl md:text-4xl text-emerald-deep mb-6 leading-tight outline-none"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              {spread.title}
            </h1>

            <div className="space-y-5">
              {spread.paragraphs.map((p, i) => (
                <p
                  key={i}
                  className="text-foreground/85 text-[1.18rem] md:text-[1.3rem] leading-[1.75] md:leading-relaxed"
                  style={{ fontFamily: "'Cormorant Garamond', serif" }}
                >
                  <BookText text={p} />
                </p>
              ))}
            </div>
          </motion.article>
        </AnimatePresence>

        {/* Page turn */}
        <div className="flex items-center justify-between gap-3 mt-14">
          <Button
            variant="outline"
            onClick={() => go(page - 1)}
            disabled={page === 0}
            className="border-emerald-deep/30 text-emerald-deep hover:bg-emerald-deep/5 disabled:opacity-30 h-12 px-5"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>

          {page === total - 1 ? (
            <Link href="/book">
              <Button className="bg-gold-warm hover:bg-gold-warm/90 text-cream font-semibold h-12 px-5">
                Back to the books
              </Button>
            </Link>
          ) : (
            <Button
              onClick={() => go(page + 1)}
              className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream font-semibold h-12 px-6"
            >
              Next
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
