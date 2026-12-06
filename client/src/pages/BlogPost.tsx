/*
 * Blog post detail page: Parallax bg. Glassmorphic editorial layout.
 * Markdown rendering. Related posts. Rye's voice. No em-dashes.
 */

import { useState, useEffect } from "react";
import { useParams, Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, ExternalLink, Calendar, Tag, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getBlogPostBySlug, blogPosts, getReadingTime } from "@/data/blogPosts";
import { metaFor } from "@shared/pageMeta";
import { coverSrcSet } from "@/data/covers";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";
import ReadingProgressBar from "@/components/ReadingProgressBar";
import { trpc } from "@/lib/trpc";
import { Mail, CheckCircle } from "lucide-react";

function BlogSubscribeForm() {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const subscribe = trpc.newsletter.subscribe.useMutation({
    onSuccess: () => setSubscribed(true),
  });

  if (subscribed) {
    return (
      <div className="flex items-center justify-center gap-2 text-emerald-deep">
        <CheckCircle className="w-5 h-5" />
        <span style={{ fontFamily: "'DM Sans', sans-serif" }}>You are on the list. A letter comes now and then.</span>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (email.trim()) subscribe.mutate({ email: email.trim() });
      }}
      className="flex flex-wrap gap-2 max-w-sm mx-auto"
    >
      <div className="relative flex-1">
        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email"
          className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white/80 border border-gold-warm/20 text-base md:text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-2 focus:ring-gold-warm/30 text-sm"
          required
        />
      </div>
      <button
        type="submit"
        disabled={subscribe.isPending}
        className="px-5 py-2.5 rounded-lg bg-emerald-deep text-cream text-sm font-medium hover:bg-emerald-deep/90 transition-colors disabled:opacity-50"
      >
        {subscribe.isPending ? "..." : "Subscribe"}
      </button>
      {subscribe.isError && (
        <p role="alert" className="w-full text-sm text-foreground/80 text-center">
          That did not go through on my side. Try again later, or{" "}
          <Link href="/contact" className="underline underline-offset-2 hover:text-gold-warm">write to me</Link>.
        </p>
      )}
    </form>
  );
}

const BG = "/images/bg/paper-sky.webp";


function isLikelyHeading(text: string, nextBlock?: string): boolean {
  const stripped = text.replace(/[^a-zA-Z0-9\s]/g, "").trim();
  if (!stripped) return false;
  // Short lines (under 80 chars) that don't end with punctuation
  // and are followed by longer content are likely headings
  const noPunctEnd = !/[.!,;:\)\]]$/.test(text.trim());
  const isShort = stripped.length < 80;
  const hasCapitalStart = /^[A-Z]/.test(stripped);
  const isNotSingleWord = stripped.split(/\s+/).length >= 2 || stripped.length > 15;
  const nextIsLonger = nextBlock ? nextBlock.trim().length > text.trim().length * 1.5 : true;
  // Check for title-case pattern (most words capitalized)
  const words = stripped.split(/\s+/);
  const capWords = words.filter(w => /^[A-Z]/.test(w)).length;
  const isTitleCase = capWords >= Math.ceil(words.length * 0.5);

  return isShort && noPunctEnd && hasCapitalStart && (isTitleCase || isNotSingleWord) && nextIsLonger;
}

function renderContent(content: string) {
  const blocks = content.split("\n\n").filter((b) => b.trim());

  return blocks.map((block, i) => {
    const trimmed = block.trim();
    const nextBlock = blocks[i + 1];

    // Explicit markdown headers
    if (trimmed.startsWith("### ")) {
      return (
        <h3
          key={i}
          className="text-xl text-emerald-deep mt-8 mb-3"
          style={{ fontFamily: "'DM Serif Display', serif" }}
        >
          {trimmed.replace(/^### /, "")}
        </h3>
      );
    }
    if (trimmed.startsWith("## ")) {
      return (
        <h2
          key={i}
          className="text-2xl text-emerald-deep mt-10 mb-4"
          style={{ fontFamily: "'DM Serif Display', serif" }}
        >
          {trimmed.replace(/^## /, "")}
        </h2>
      );
    }
    if (trimmed.startsWith("# ")) {
      return (
        <h2
          key={i}
          className="text-2xl text-emerald-deep mt-10 mb-4"
          style={{ fontFamily: "'DM Serif Display', serif" }}
        >
          {trimmed.replace(/^# /, "")}
        </h2>
      );
    }

    // YouTube embeds - detect [youtube:VIDEO_ID] pattern
    const ytMatch = trimmed.match(/^\[youtube:([a-zA-Z0-9_-]+)\](?:\s*(.+))?$/);
    if (ytMatch) {
      const videoId = ytMatch[1];
      const caption = ytMatch[2];
      return (
        <div key={i} className="my-8">
          <div className="relative w-full rounded-xl overflow-hidden shadow-lg" style={{ paddingBottom: '56.25%' }}>
            <iframe
              className="absolute inset-0 w-full h-full"
              src={`https://www.youtube.com/embed/${videoId}`}
              title={caption || 'Video'}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
          {caption && (
            <p className="text-center text-sm text-foreground/70 mt-3 italic" style={{ fontFamily: "'DM Sans', sans-serif" }}>
              {caption}
            </p>
          )}
        </div>
      );
    }

    // Blockquotes
    if (trimmed.startsWith(">") || trimmed.startsWith('"')) {
      const quoteText = trimmed.replace(/^[>"]+\s*/, "").replace(/[\u201c\u201d]+$/, "");
      return (
        <blockquote
          key={i}
          className="border-l-4 border-gold-warm/40 pl-5 py-2 my-6 italic text-foreground/80"
          style={{
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: "1.25rem",
          }}
        >
          {quoteText}
        </blockquote>
      );
    }

    // Bold-only lines as subheadings
    if (/^\*\*[^*]+\*\*$/.test(trimmed)) {
      return (
        <h3
          key={i}
          className="text-lg font-bold text-emerald-deep mt-6 mb-2"
          style={{ fontFamily: "'DM Serif Display', serif" }}
        >
          {trimmed.replace(/\*\*/g, "")}
        </h3>
      );
    }

    // Detect table-like content (lines with | separators or tab-separated columns)
    if (trimmed.includes("\n") && (trimmed.split("\n").every(l => l.includes("|") || l.includes("\t") || l.trim() === ""))) {
      const rows = trimmed.split("\n").filter(r => r.trim());
      return (
        <div key={i} className="overflow-x-auto my-6">
          <table className="w-full text-sm border-collapse">
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className={ri === 0 ? "bg-emerald-deep/10 font-semibold" : "border-b border-gold-warm/10"}>
                  {row.split(/[|\t]/).map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-foreground/80">{cell.trim()}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    // Detect implicit headings (short, title-case lines without ending punctuation)
    if (!trimmed.includes("\n") && isLikelyHeading(trimmed, nextBlock)) {
      return (
        <h3
          key={i}
          className="text-xl text-emerald-deep mt-8 mb-3"
          style={{ fontFamily: "'DM Serif Display', serif" }}
        >
          {trimmed}
        </h3>
      );
    }

    // Regular paragraph
    return (
      <p
        key={i}
        className="text-foreground/85 leading-relaxed mb-5"
        style={{ fontFamily: "'DM Sans', sans-serif", fontSize: "1.1rem" }}
        dangerouslySetInnerHTML={{
          __html: trimmed
            .replace(
              /\*\*(.+?)\*\*/g,
              '<strong class="text-emerald-deep/90">$1</strong>'
            )
            .replace(/\*(.+?)\*/g, "<em>$1</em>")
            .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-emerald-deep underline hover:text-gold-warm transition-colors">$1</a>')
            .replace(/(?<!href=")(https?:\/\/[^\s<"]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-emerald-deep underline hover:text-gold-warm transition-colors">$1</a>')
            .replace(/\n/g, "<br />"),
        }}
      />
    );
  });
}

export default function BlogPost() {
  const params = useParams<{ slug: string }>();
  const [, setLocation] = useLocation();
  const post = getBlogPostBySlug(params.slug || "");

  // in-app arrivals get the post's own title (a direct load gets it from the server)
  useEffect(() => {
    document.title = metaFor(post ? `/blog/${params.slug}` : "/__not-found__", { blogPost: getBlogPostBySlug }).title;
  }, [post, params.slug]);

  if (!post) {
    return (
      <div className="pt-32 pb-20 text-center">
        <h1
          className="text-2xl text-emerald-deep mb-4"
          style={{ fontFamily: "'DM Serif Display', serif" }}
        >
          Post Not Found
        </h1>
        <Link href="/blog">
          <Button
            variant="outline"
            className="border-emerald-deep text-emerald-deep"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Writings
          </Button>
        </Link>
      </div>
    );
  }

  const related = blogPosts
    .filter((p) => p.category === post.category && p.slug !== post.slug)
    .slice(0, 3);

  // JSON-LD structured data for blog post
  useEffect(() => {
    if (!post) return;
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: post.title,
      description: post.excerpt,
      datePublished: post.date,
      author: {
        "@type": "Person",
        name: "Rye (Rieki) Cordon",
        jobTitle: "Game designer for real-life regenerative villages",
        url: window.location.origin,
      },
      publisher: {
        "@type": "Person",
        name: "Rye (Rieki) Cordon",
      },
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": window.location.href,
      },
      articleSection: post.category.replace(/-/g, " "),
      wordCount: post.content.split(/\s+/).length,
      keywords: post.category.replace(/-/g, " "),
    };
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonLd);
    script.id = "blogpost-jsonld";
    // Remove any existing one first
    const existing = document.getElementById("blogpost-jsonld");
    if (existing) existing.remove();
    document.head.appendChild(script);
    return () => {
      const el = document.getElementById("blogpost-jsonld");
      if (el) el.remove();
    };
  }, [post]);

  return (
    <ParallaxPage bgImage={BG} speed={0.15} overlay="rgba(255,255,255,0.15)">
      <ReadingProgressBar />
      {/* Header */}
      <section className="pt-28 pb-12 md:pt-36 md:pb-16">
        <div className="container max-w-3xl">
          <GlassCard variant="light" className="p-6 md:p-10">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <Link href="/blog">
                <span className="inline-flex items-center gap-1.5 text-sm text-emerald-deep/70 hover:text-emerald-deep transition-colors mb-6 cursor-pointer">
                  <ArrowLeft className="w-4 h-4" />
                  Back to Writings
                </span>
              </Link>

              <div className="flex items-center gap-3 mb-4">
                <span className="flex items-center gap-1.5 text-[#8a5a1c] text-sm font-semibold uppercase tracking-wider">
                  <Tag className="w-3.5 h-3.5" />
                  {post.category.replace(/-/g, " ")}
                </span>
                <span className="text-foreground/50">·</span>
                <span className="flex items-center gap-1.5 text-foreground/65 text-sm">
                  <Calendar className="w-3.5 h-3.5" />
                  {new Date(post.date).toLocaleDateString("en-US", {
                    timeZone: "UTC",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </span>
                <span className="text-foreground/50">·</span>
                <span className="flex items-center gap-1.5 text-foreground/65 text-sm">
                  <Clock className="w-3.5 h-3.5" />
                  {getReadingTime(post.content)} min read
                </span>
              </div>

              <h1
                className="text-3xl md:text-4xl lg:text-5xl text-emerald-deep leading-tight mb-4"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                {post.title}
              </h1>

              <p
                className="text-foreground/80 text-lg"
                style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.25rem" }}
              >
                {post.excerpt}
              </p>
            </motion.div>
          </GlassCard>
        </div>
      </section>

      {/* Hero Image */}
      {post.image && (
        <section className="pb-4 md:pb-6">
          <div className="container max-w-3xl">
            <GlassCard variant="medium" className="overflow-hidden p-0">
              <img
                src={post.image}
                srcSet={coverSrcSet(post.image)}
                sizes="(min-width: 768px) 768px, 100vw"
                alt={post.title}
                className="w-full h-48 sm:h-64 md:h-80 object-cover"
                loading="eager"
                fetchPriority="high"
              />
            </GlassCard>
          </div>
        </section>
      )}

      {/* Content */}
      <section className="py-12 md:py-16">
        <div className="container max-w-3xl">
          <GlassCard variant="heavy" className="p-6 md:p-10">
            <motion.article
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="max-w-none"
            >
              {renderContent(post.content)}
            </motion.article>

            {/* Source link */}
            {post.sourceUrl && (
            <div className="mt-12 pt-8 border-t border-gold-warm/20">
              <a
                href={post.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-sm text-emerald-deep hover:text-gold-warm transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                Read original on{" "}
                {post.source === "steemit"
                  ? "Steemit"
                  : post.source === "medium"
                    ? "Medium"
                    : "LinkedIn"}
              </a>
            </div>
            )}

            {/* Author */}
            <div className="mt-8 p-5 bg-sage-light/50 rounded-xl flex items-center gap-4">
              <img
                src="/images/rye-avatar.webp"
                alt="Rye Cordon"
                className="w-14 h-14 rounded-full object-cover"
              />
              <div>
                <p
                  className="font-semibold text-emerald-deep"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  Rye (Rieki) Cordon
                </p>
                <p className="text-foreground/75">
                  Game designer for real-life regenerative villages, and father.
                </p>
              </div>
            </div>
          </GlassCard>
        </div>
      </section>

      {/* Subscribe CTA */}
      <section className="py-6 md:py-8">
        <div className="container max-w-3xl">
          <GlassCard variant="medium" className="p-6 md:p-8 text-center">
            <h3
              className="text-xl md:text-2xl text-emerald-deep mb-3"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              Want More Like This?
            </h3>
            <p
              className="text-foreground/75 mb-5 max-w-md mx-auto"
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              I only send emails when I have something genuinely worth sharing. No spam. No filler. Just the good stuff.
            </p>
            <BlogSubscribeForm />
          </GlassCard>
        </div>
      </section>

      {/* Related */}
      {related.length > 0 && (
        <section className="py-12 md:py-16">
          <div className="container max-w-3xl">
            <GlassCard variant="light" className="p-6 md:p-8">
              <h3
                className="text-xl text-emerald-deep mb-6"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Related Writings
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {related.map((r) => (
                  <Link key={r.slug} href={`/blog/${r.slug}`}>
                    <div className="group p-4 rounded-lg bg-white/50 hover:bg-white/80 border border-white/40 transition-colors cursor-pointer">
                      <p className="text-[#8a5a1c] text-sm font-semibold uppercase tracking-wider mb-1">
                        {r.category.replace(/-/g, " ")}
                      </p>
                      <h4
                        className="text-emerald-deep group-hover:text-gold-warm transition-colors line-clamp-2"
                        style={{ fontFamily: "'DM Serif Display', serif" }}
                      >
                        {r.title}
                      </h4>
                    </div>
                  </Link>
                ))}
              </div>
            </GlassCard>
          </div>
        </section>
      )}

      <div className="h-20" />
    </ParallaxPage>
  );
}
