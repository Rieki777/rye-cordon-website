/*
 * Writings page: Two distinct sections.
 * 1. LinkedIn Posts (short reflections) with RSS feed link
 * 2. Long-Form Articles (Steemit, Medium essays)
 * Parallax bg. Glassmorphic cards. Rye's voice. No em-dashes.
 */

import { useState, useMemo, useRef } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { ArrowRight, Filter, Linkedin, FileText, Rss, Clock, Lock } from "lucide-react";
import { blogPosts, categories, getReadingTime, type BlogPost } from "@/data/blogPosts";
import { Button } from "@/components/ui/button";
import { coverSrcSet } from "@/data/covers";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.08, duration: 0.5, ease: "easeOut" as const },
  }),
};

const BG = "/images/bg/paper-sky.webp";


/* Split posts into LinkedIn (short) and long-form */
const linkedinPosts = blogPosts
  .filter((p) => p.source === "linkedin")
  .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

const longFormPosts = blogPosts
  .filter((p) => p.source !== "linkedin")
  .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

const longFormCategories = [
  { key: "all", label: "All" },
  ...Object.entries(categories)
    .filter(([key]) => key !== "linkedin")
    .map(([key, val]) => ({ key, label: val.label })),
];

const shortDate = (d: string) =>
  new Date(d).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });

/** the LinkedIn post id in a post's source url, if it has one */
const activityId = (url: string) => url.split("activity-")[1]?.split("-")[0] ?? "";

/*
 * A LinkedIn post that waits as plain text until the reader asks for it, so
 * LinkedIn's trackers only load for people who choose to load the post.
 */
function LinkedInCard({ post }: { post: BlogPost }) {
  const [loaded, setLoaded] = useState(false);
  const loadBtn = useRef<HTMLButtonElement>(null);
  const hideBtn = useRef<HTMLButtonElement>(null);
  const id = activityId(post.sourceUrl);
  const date = (
    <div className="flex items-center justify-between gap-3">
      <span className="inline-flex items-center gap-1.5 rounded border border-[#07407f]/40 px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-[#07407f]">
        <Linkedin className="w-3.5 h-3.5" aria-hidden="true" />
        LinkedIn
      </span>
      <span className="text-sm text-foreground/70">{shortDate(post.date)}</span>
    </div>
  );

  if (loaded && id) {
    return (
      <GlassCard variant="medium" className="p-5 flex flex-col gap-4">
        {date}
        <iframe
          src={`https://www.linkedin.com/embed/feed/update/urn:li:activity:${id}`}
          height="400"
          width="100%"
          frameBorder="0"
          allowFullScreen
          title={post.title}
          className="bg-white rounded-lg"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-foreground/70 m-0">Loaded because you asked.</p>
          <button
            ref={hideBtn}
            type="button"
            className="min-h-11 rounded-md border border-foreground/40 px-4 text-sm font-medium text-foreground hover:bg-white/60"
            onClick={() => {
              setLoaded(false);
              window.setTimeout(() => loadBtn.current?.focus(), 0);
            }}
          >
            Hide it again
          </button>
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard variant="medium" className="p-5 md:p-6 flex flex-col gap-3 h-full">
      {date}
      <h3 className="text-xl md:text-2xl text-emerald-deep m-0" style={{ fontFamily: "'DM Serif Display', serif" }}>
        {post.title}
      </h3>
      <p className="text-foreground/80 leading-relaxed m-0 line-clamp-4">{post.excerpt}</p>
      <div className="mt-auto flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 border-t border-dashed border-foreground/25 pt-4">
        {id && (
          <button
            ref={loadBtn}
            type="button"
            className="min-h-12 rounded-md bg-emerald-deep px-5 text-sm font-medium text-white hover:bg-emerald-deep/90"
            onClick={() => {
              setLoaded(true);
              window.setTimeout(() => hideBtn.current?.focus(), 0);
            }}
          >
            Load the post from LinkedIn
          </button>
        )}
        <Link href={`/blog/${post.slug}`} className="flex items-center justify-center sm:justify-start text-center sm:text-left py-2 min-h-11 md:min-h-0 md:block text-emerald-deep underline underline-offset-4 hover:text-gold-ink">
          Or read it here on my site
        </Link>
      </div>
      {id && (
        <p className="m-0 flex items-center gap-2 text-sm text-foreground/70">
          <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
          Loading it shares your visit with LinkedIn.
        </p>
      )}
    </GlassCard>
  );
}

export default function Blog() {
  const [activeCategory, setActiveCategory] = useState("all");

  const filteredLongForm = useMemo(() => {
    if (activeCategory === "all") return longFormPosts;
    return longFormPosts.filter((p) => p.category === activeCategory);
  }, [activeCategory]);

  return (
    <ParallaxPage bgImage={BG} speed={0.3} overlay="rgba(255,255,255,0.12)">
      {/* Hero */}
      <section className="pt-28 pb-16 md:pt-36 md:pb-20">
        <div className="container text-center">
          <GlassCard variant="medium" className="p-8 md:p-12 max-w-3xl mx-auto">
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-gold-ink text-sm uppercase tracking-[0.25em] mb-3"
            >
              From Rye Cordon
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="text-3xl md:text-5xl text-emerald-deep mb-4"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              Writings
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="text-foreground/85 max-w-lg mx-auto leading-relaxed"
              style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: "1.3rem",
              }}
            >
              Essays and dispatches on regenerative economics, village design,
              governance, and health. A decade of thinking in public.
            </motion.p>
          </GlassCard>
        </div>
      </section>

      {/* ===== LINKEDIN POSTS SECTION ===== */}
      <section className="py-12 md:py-16">
        <div className="container">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            variants={fadeUp}
            custom={0}
            className="mb-8"
          >
            <GlassCard variant="light" className="p-5 md:p-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#07407f]/15 flex items-center justify-center shrink-0">
                    <Linkedin className="w-5 h-5 text-[#07407f]" />
                  </div>
                  <div>
                    <h2
                      className="text-xl md:text-2xl text-emerald-deep"
                      style={{ fontFamily: "'DM Serif Display', serif" }}
                    >
                      LinkedIn Reflections
                    </h2>
                    <p className="text-foreground/70">
                      Short-form thoughts on regeneration, economics, and life
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Button asChild
                      size="sm"
                      variant="outline"
                      className="border-[#07407f]/40 text-[#07407f] hover:bg-[#07407f] hover:text-white text-xs"
                    >
                    <a
                    href="https://www.linkedin.com/in/rieki-cordon777/recent-activity/all/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                      <Rss className="w-3.5 h-3.5 mr-1.5" />
                      Follow on LinkedIn
                    </a>
                  </Button>
                </div>
              </div>
            </GlassCard>
          </motion.div>

          {/* The newest LinkedIn posts: text first, the embed only on request */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8 items-start">
            {linkedinPosts.slice(0, 4).map((post, i) => (
              <motion.div
                key={post.slug}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: "-40px" }}
                variants={fadeUp}
                custom={i}
              >
                <LinkedInCard post={post} />
              </motion.div>
            ))}
          </div>

          {/* Remaining LinkedIn posts as cards */}
          {linkedinPosts.length > 4 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {linkedinPosts.slice(4).map((post, i) => (
                <motion.div
                  key={post.slug}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, margin: "-40px" }}
                  variants={fadeUp}
                  custom={i % 6}
                >
                  <Link href={`/blog/${post.slug}`}>
                    <GlassCard
                      variant="medium"
                      className="h-full hover:bg-white/85 transition-all group overflow-hidden"
                    >
                      {post.image && (
                        <div className="w-full h-32 sm:h-36 overflow-hidden">
                          <img
                            src={post.image}
                            srcSet={coverSrcSet(post.image)}
                            sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw"
                            alt={post.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            loading="lazy"
                          />
                        </div>
                      )}
                      <div className="p-5 flex flex-col h-full">
                        <div className="flex items-center gap-2 mb-2">
                          <Linkedin className="w-3.5 h-3.5 text-[#07407f]" />
                          <span className="text-foreground/70 text-sm">
                            {new Date(post.date).toLocaleDateString("en-US", {
                              timeZone: "UTC",
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                          <span className="text-foreground/50" aria-hidden="true">|</span>
                          <Clock className="w-3.5 h-3.5 text-foreground/70" />
                          <span className="text-foreground/70 text-sm">{getReadingTime(post.content)} min</span>
                        </div>
                        <h3
                          className="text-base text-emerald-deep mb-2 group-hover:text-gold-ink transition-colors line-clamp-2"
                          style={{ fontFamily: "'DM Serif Display', serif" }}
                        >
                          {post.title}
                        </h3>
                        <p className="text-foreground/75 leading-relaxed flex-1 line-clamp-3">
                          {post.excerpt}
                        </p>
                        <div className="mt-3 flex items-center gap-1 text-[#07407f] text-xs font-medium group-hover:text-gold-ink transition-colors">
                          Read <ArrowRight className="w-3 h-3" />
                        </div>
                      </div>
                    </GlassCard>
                  </Link>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ===== DIVIDER ===== */}
      <div className="container">
        <div className="sunbeam-line opacity-40" />
      </div>

      {/* ===== LONG-FORM ARTICLES SECTION ===== */}
      <section className="py-12 md:py-16">
        <div className="container">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            variants={fadeUp}
            custom={0}
            className="mb-8"
          >
            <GlassCard variant="light" className="p-5 md:p-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-emerald-deep/15 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-emerald-deep" />
                  </div>
                  <div>
                    <h2
                      className="text-xl md:text-2xl text-emerald-deep"
                      style={{ fontFamily: "'DM Serif Display', serif" }}
                    >
                      Long-Form Articles
                    </h2>
                    <p className="text-foreground/70">
                      Deep dives into regenerative economics, philosophy, health, and village design
                    </p>
                  </div>
                </div>
              </div>
            </GlassCard>
          </motion.div>

          {/* Category filters */}
          <GlassCard variant="light" className="p-4 mb-8">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 md:flex-wrap">
              <Filter className="w-4 h-4 text-emerald-deep/60 shrink-0" />
              {longFormCategories.map((cat) => (
                <motion.button
                  key={cat.key}
                  onClick={() => setActiveCategory(cat.key)}
                  whileTap={{ scale: 0.92 }}
                  whileHover={{ scale: 1.05 }}
                  animate={activeCategory === cat.key ? { scale: [1, 1.08, 1] } : {}}
                  transition={{ duration: 0.3 }}
                  className={`shrink-0 min-h-11 md:min-h-0 px-4 py-2 rounded-full text-sm font-medium transition-all ${
                    activeCategory === cat.key
                      ? "bg-emerald-deep text-cream shadow-sm"
                      : "bg-white/60 text-foreground/70 hover:text-emerald-deep hover:bg-white/80 border border-white/40"
                  }`}
                >
                  {cat.label}
                </motion.button>
              ))}
            </div>
          </GlassCard>

          {/* Long-form posts grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredLongForm.map((post, i) => (
              <motion.div
                key={post.slug}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: "-40px" }}
                variants={fadeUp}
                custom={i % 6}
              >
                <Link href={`/blog/${post.slug}`}>
                  <GlassCard
                    variant="medium"
                    className="h-full hover:bg-white/85 transition-all group overflow-hidden hover:shadow-xl hover:-translate-y-1 duration-300"
                  >
                    {post.image && (
                      <div className="w-full h-40 sm:h-48 overflow-hidden">
                        <img
                          src={post.image}
                          srcSet={coverSrcSet(post.image)}
                          sizes="(min-width: 1024px) 400px, (min-width: 768px) 50vw, 100vw"
                          alt={post.title}
                          className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700 ease-out"
                          loading="lazy"
                        />
                      </div>
                    )}
                    <div className="p-6 flex-1 flex flex-col h-full">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-gold-ink text-sm font-semibold uppercase tracking-wider">
                          {post.category.replace(/-/g, " ")}
                        </span>
                        <span className="text-foreground/50">·</span>
                        <span className="text-foreground/70 text-sm">
                          {new Date(post.date).toLocaleDateString("en-US", {
                            timeZone: "UTC",
                            year: "numeric",
                            month: "short",
                          })}
                        </span>
                        <span className="text-foreground/50">·</span>
                        <span className="text-foreground/70 text-sm flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {getReadingTime(post.content)} min read
                        </span>
                      </div>
                      <h3
                        className="text-lg text-emerald-deep mb-3 group-hover:text-gold-ink transition-colors line-clamp-2"
                        style={{ fontFamily: "'DM Serif Display', serif" }}
                      >
                        {post.title}
                      </h3>
                      <p className="text-foreground/75 leading-relaxed flex-1 line-clamp-3">
                        {post.excerpt}
                      </p>
                      <div className="mt-4 flex items-center justify-between">
                        <span className="text-sm text-foreground/70 capitalize">
                          via {post.source}
                        </span>
                        <span className="flex items-center gap-1 text-emerald-deep text-sm font-medium group-hover:text-gold-ink transition-colors">
                          Read <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </GlassCard>
                </Link>
              </motion.div>
            ))}
          </div>

          {filteredLongForm.length === 0 && (
            <div className="text-center py-20">
              <GlassCard variant="light" className="inline-block px-8 py-6">
                <p className="text-foreground/70">No posts in this category yet.</p>
              </GlassCard>
            </div>
          )}
        </div>
      </section>

      <div className="h-20" />
    </ParallaxPage>
  );
}
