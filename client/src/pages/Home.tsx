/*
 * Home page: Multi-section parallax background (aerial village > food forest > soil hyphae).
 * Glassmorphic cards. Rye's voice. No em-dashes. No LLM patterns.
 * Design: "Forest clearing in midday sun" warm editorial solarpunk.
 */

import { useState, useEffect } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, BookOpen, Download, Heart, Sprout, Users, X, Sparkles, BookMarked } from "lucide-react";
import { Button } from "@/components/ui/button";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";
import { blogPosts } from "@/data/blogPosts";

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.12, duration: 0.5, ease: "easeOut" as const },
  }),
};

const slideFromSide = {
  hidden: (i: number) => ({ opacity: 0, x: i % 2 === 0 ? -40 : 40 }),
  visible: (i: number) => ({
    opacity: 1,
    x: 0,
    transition: { delay: i * 0.15, duration: 0.6, ease: "easeOut" as const },
  }),
};

const scaleIn = {
  hidden: { opacity: 0, scale: 0.85 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.7, ease: "easeOut" as const },
  },
};

/* Single cohesive background: homestead village with river, lake, community center */
const BG_DESKTOP = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/pOzOblpFJJtcclZl.jpg";
const BG_MOBILE = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/qxoCRCgrXVcVrjMD.jpg";

const PROFILE = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/tvFSvySAwRPseRkd.png";
const VILLAGE = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/pCByqDVmfpRgbzjE.png";
const BOOK_CHILDRENS = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/QFfHxSeZHaGRfLsE.pdf";
const BOOK_FULL = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/SYbsbMzlBalxPPVw.pdf";

/* Official org icons */
const HEART_LOGO = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/QMRFftMcDTGauKFC.jpg";
const SEEDS_ICON = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/pfLHdeoqhwFlZTQS.png";
const HYPHA_ICON = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/QaCSHGUgdkQrNwdk.jpg";
const REGENCIVICS_ICON = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/kUfzmyzTMplHLABt.png";

const journeyItems = [
  {
    year: "2014 - 2017",
    title: "The Heart Collaborative",
    desc: "Founded a holistic cooperative rooted in HEART-centric ethics: Holism, Ecocentrism, Altruism, Regenerative, Transformative. This was the laboratory for everything that came after.",
    icon: Heart,
    logo: HEART_LOGO,
  },
  {
    year: "2017 - 2021",
    title: "SEEDS",
    desc: "Co-created a regenerative economic system. Instead of rewarding extraction, we designed money that flows toward ecological stewardship and community building.",
    icon: Sprout,
    logo: SEEDS_ICON,
  },
  {
    year: "2019 - 2021",
    title: "Hypha DAO",
    desc: "Built decentralized organizational tools for the regenerative movement. Governance, compensation, and coordination... without hierarchy.",
    icon: Users,
    logo: HYPHA_ICON,
  },
  {
    year: "2026 - Present",
    title: "ReGen Civics",
    desc: "Back from a fatherhood sabbatical with deeper clarity. Building regenerative civic infrastructure that collaborates closely with Hypha and SEEDS, using their tools to design village economies.",
    icon: Sprout,
    logo: REGENCIVICS_ICON,
  },
];


export default function Home() {
  const recentPosts = blogPosts.slice(0, 3);
  const [isMobile, setIsMobile] = useState(false);
  const [showBookModal, setShowBookModal] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  // JSON-LD structured data for homepage
  useEffect(() => {
    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Person",
          "@id": "#rye-cordon",
          name: "Rye (Rieki) Cordon",
          alternateName: "Rieki Cordon",
          jobTitle: "Regenerative Systems Designer",
          description: "Regenerative systems designer, holistic health coach, and father. Over a decade building cryptocurrency systems, decentralized governance, and village economies that serve life.",
          image: PROFILE,
          knowsAbout: [
            "Regenerative Economics",
            "Cryptocurrency Design",
            "Decentralized Governance",
            "Village Economy Design",
            "Holistic Health",
            "Permaculture",
            "Community Design",
          ],
          sameAs: [
            "https://www.linkedin.com/in/rieki-cordon777/",
            "https://www.regencivics.com",
            "https://www.youtube.com/@SEEDSRegenerativeEconomies",
          ],
          founder: [
            { "@type": "Organization", name: "The Heart Collaborative" },
            { "@type": "Organization", name: "SEEDS", url: "https://joinseeds.earth" },
            { "@type": "Organization", name: "ReGen Civics", url: "https://www.regencivics.com" },
          ],
        },
        {
          "@type": "ProfilePage",
          name: "Rye Cordon - Catalyzing the Regenerative Renaissance",
          description: "Personal website of Rye (Rieki) Cordon. Writings, resources, and services for regenerative economics, village design, and holistic health.",
          mainEntity: { "@id": "#rye-cordon" },
        },
        {
          "@type": "WebSite",
          name: "Rye Cordon",
          description: "Catalyzing the Regenerative Renaissance. Designing economies, communities, and systems that serve life.",
          author: { "@id": "#rye-cordon" },
        },
      ],
    };
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonLd);
    script.id = "home-jsonld";
    document.head.appendChild(script);
    return () => {
      const existing = document.getElementById("home-jsonld");
      if (existing) existing.remove();
    };
  }, []);

  return (
    <>
    <ParallaxPage bgImage={isMobile ? BG_MOBILE : BG_DESKTOP} speed={0.35} overlay="rgba(0,0,0,0.08)" bottomColor="#2a1a0e">
      {/* ===== HERO ===== */}
      <section className="min-h-[100svh] flex items-center justify-center relative">
        {/* Darken just the hero area for text readability */}
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.1) 60%, transparent 100%)' }} />

        <div className="relative z-10 container text-center py-32 md:py-40" style={{ textShadow: '0 2px 12px rgba(0,0,0,0.5), 0 1px 4px rgba(0,0,0,0.3)' }}>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.7 }}
            className="text-gold-light text-sm md:text-base uppercase tracking-[0.25em] mb-4"
            style={{ fontFamily: "'DM Sans', sans-serif" }}
          >
            Catalyzing the
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.8 }}
            className="text-3xl sm:text-4xl md:text-5xl lg:text-7xl text-cream leading-tight mb-6"
            style={{ fontFamily: "'DM Serif Display', serif" }}
          >
            Regenerative
            <br />
            Renaissance
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7, duration: 0.7 }}
            className="text-cream/90 max-w-xl mx-auto mb-10 leading-relaxed"
            style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.35rem" }}
          >
            Designing economies, communities, and systems that serve life...
            from village gardens to global movements.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1, duration: 0.6 }}
            className="flex flex-col sm:flex-row gap-3 justify-center items-center"
          >
            <Link href="/work-with-me">
              <Button
                size="lg"
                className="bg-gold-warm hover:bg-gold-warm/90 text-cream font-semibold px-6 sm:px-8 h-12 sm:h-13 text-base w-full sm:w-auto"
              >
                Work With Me
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </Link>
              <Button
                size="lg"
                className="relative overflow-hidden bg-emerald-deep hover:bg-emerald-deep/90 text-cream font-semibold px-6 sm:px-8 h-12 sm:h-13 text-base w-full sm:w-auto book-shimmer"
                onClick={() => setShowBookModal(true)}
              >
                <Download className="w-4 h-4 mr-2" />
                Free Book
                <span className="absolute inset-0 shimmer-sweep pointer-events-none" />
              </Button>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.5 }}
          className="absolute bottom-8 left-1/2 -translate-x-1/2"
        >
          <div className="w-6 h-10 rounded-full border-2 border-cream/40 flex justify-center pt-2">
            <motion.div
              animate={{ y: [0, 12, 0] }}
              transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
              className="w-1.5 h-1.5 rounded-full bg-cream/60"
            />
          </div>
        </motion.div>
      </section>

      {/* ===== ABOUT ===== */}
      <section className="py-20 md:py-28">
        <div className="container">
          <GlassCard variant="heavy" className="p-8 md:p-12">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-14 items-center">
              <motion.div
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: "-100px" }}
                variants={fadeUp}
                custom={0}
              >
                <div className="relative">
                  <motion.img
                    src={PROFILE}
                    alt="Rye Cordon"
                    className="w-56 h-56 md:w-72 md:h-72 rounded-2xl object-cover shadow-xl mx-auto md:mx-0"
                    animate={{ y: [0, -8, 0] }}
                    transition={{ repeat: Infinity, duration: 5, ease: "easeInOut" }}
                  />
                  <div className="absolute -bottom-3 -right-3 w-56 h-56 md:w-72 md:h-72 rounded-2xl border-2 border-gold-warm/30 -z-10" />
                </div>
              </motion.div>

              <motion.div
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: "-100px" }}
              >
                <motion.p
                  variants={fadeUp}
                  custom={0}
                  className="text-gold-warm text-sm uppercase tracking-[0.2em] mb-3"
                  style={{ fontFamily: "'DM Sans', sans-serif" }}
                >
                  About
                </motion.p>
                <motion.h2
                  variants={fadeUp}
                  custom={1}
                  className="text-3xl md:text-4xl text-emerald-deep mb-6"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  Rye (Rieki) Cordon
                </motion.h2>
                <motion.div variants={fadeUp} custom={2} className="space-y-4 text-foreground/90 leading-relaxed text-base md:text-lg">
                  <p>
                    I'm a regenerative systems designer, holistic health coach, and father.
                    For over a decade I've been working on a question that won't leave me alone:
                    <em> how do we design systems that actually serve life?</em>
                  </p>
                  <p>
                    That question led me to found <strong>The Heart Collaborative</strong>,
                    co-create <strong>SEEDS</strong> (a regenerative economic system), and help
                    build <strong>Hypha DAO</strong> (decentralized governance for the regenerative movement).
                  </p>
                  <p>
                    After four years focused on fatherhood (the most regenerative work I've ever done)
                    I'm back and building <strong>ReGen Civics</strong>, which collaborates closely
                    with Hypha and SEEDS using their tools and infrastructure to design regenerative
                    civic systems and village economies.
                  </p>
                </motion.div>
                <motion.div variants={fadeUp} custom={3} className="mt-8">
                  <Link href="/journey">
                    <Button className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream h-11 px-6">
                      Read My Full Story
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                  </Link>
                </motion.div>
              </motion.div>
            </div>
          </GlassCard>
        </div>
      </section>

      {/* ===== PULL QUOTE ===== */}
      <section className="py-16 md:py-20">
        <div className="container max-w-3xl text-center">
          <GlassCard variant="light" className="p-8 md:p-12">
            <motion.blockquote
              initial={{ opacity: 0, scale: 0.95 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="text-xl md:text-2xl lg:text-3xl text-emerald-deep leading-relaxed"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontStyle: "italic" }}
            >
              "The Regenerative Renaissance isn't just an idea. It's an economic
              movement. And like any movement, it needs fuel. That fuel is a new kind
              of money... money designed to flow toward regeneration rather than extraction."
            </motion.blockquote>
            <div className="sunbeam-line w-24 mx-auto mt-8" />
          </GlassCard>
        </div>
      </section>

      {/* ===== JOURNEY PREVIEW ===== */}
      <section className="py-20 md:py-28">
        <div className="container">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-80px" }}
            className="text-center mb-14"
          >
            <GlassCard variant="light" className="inline-block px-8 py-4 mb-6">
              <motion.p
                variants={fadeUp}
                custom={0}
                className="text-gold-warm text-sm uppercase tracking-[0.2em] mb-2"
              >
                The Path
              </motion.p>
              <motion.h2
                variants={fadeUp}
                custom={1}
                className="text-3xl md:text-4xl text-emerald-deep"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                A Decade of Building for Life
              </motion.h2>
            </GlassCard>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {journeyItems.map((item, i) => (
              <motion.div
                key={item.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: "-60px" }}
                variants={slideFromSide}
                custom={i}
              >
                <GlassCard variant="medium" className="p-6 md:p-8 h-full hover:bg-white/85 transition-all">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-full bg-sage-light/80 flex items-center justify-center shrink-0 overflow-hidden">
                      {item.logo ? (
                        <img src={item.logo} alt={item.title} className="w-10 h-10 object-contain rounded-full" />
                      ) : (
                        <item.icon className="w-5 h-5 text-emerald-deep" />
                      )}
                    </div>
                    <div>
                      <p className="text-gold-warm text-sm font-semibold mb-1">{item.year}</p>
                      <h3
                        className="text-xl text-emerald-deep mb-2"
                        style={{ fontFamily: "'DM Serif Display', serif" }}
                      >
                        {item.title}
                      </h3>
                      <p className="text-foreground/80 leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                </GlassCard>
              </motion.div>
            ))}
          </div>

          <div className="text-center mt-10">
            <Link href="/journey">
              <Button variant="outline" className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream h-11 px-6 bg-white/60 backdrop-blur-sm">
                View Full Story
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* ===== SOCIAL PROOF ===== */}
      <section className="py-10 md:py-14">
        <div className="container max-w-4xl">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >
            <GlassCard variant="light" className="px-6 py-5 md:px-10 md:py-6">
              <p className="text-center text-foreground/80 text-base md:text-lg leading-relaxed">
                <span className="text-emerald-deep font-semibold">10,000+ SEEDS citizens</span> across our Earth.{" "}
                <span className="text-emerald-deep font-semibold">$20M+</span> in regenerative funding deployed.{" "}
                <span className="text-emerald-deep font-semibold">4 organizations</span> founded over{" "}
                <span className="text-emerald-deep font-semibold">10+ years</span> of building.
              </p>
            </GlassCard>
          </motion.div>
        </div>
      </section>


      {/* ===== FREE BOOK ===== */}
      <section className="py-20 md:py-28">
        <div className="container">
          <GlassCard variant="dark" className="p-8 md:p-12 relative overflow-hidden book-glow-border">
            {/* Village illustration as subtle bg */}
            <div
              className="absolute inset-0 opacity-15 bg-cover bg-center"
              style={{ backgroundImage: `url(${VILLAGE})` }}
            />
            <div className="relative z-10 max-w-2xl mx-auto text-center">
              <motion.div
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
              >
                <motion.div variants={fadeUp} custom={0}>
                  <BookOpen className="w-10 h-10 text-gold-warm mx-auto mb-4" />
                </motion.div>
                <motion.h2
                  variants={fadeUp}
                  custom={1}
                  className="text-3xl md:text-4xl text-cream mb-4"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  Free Book
                </motion.h2>
                <motion.p
                  variants={fadeUp}
                  custom={2}
                  className="text-2xl text-gold-light mb-2"
                  style={{ fontFamily: "'Cormorant Garamond', serif", fontStyle: "italic" }}
                >
                  A Day in the Life of a ReGen NeighborGood
                </motion.p>
                <motion.p
                  variants={fadeUp}
                  custom={3}
                  className="text-cream/70 mb-8 leading-relaxed"
                >
                  What does daily life actually look like in a regenerative community?
                  From sunrise garden walks to fire ceremonies under the stars...
                  this illustrated book paints a picture of the world we're building together.
                </motion.p>
                <motion.div variants={fadeUp} custom={4}>
                  <Button
                    size="lg"
                    className="bg-gold-warm hover:bg-gold-warm/90 text-cream font-semibold px-10 h-12 text-base"
                    onClick={() => setShowBookModal(true)}
                  >
                    <Download className="w-5 h-5 mr-2" />
                    Download Free PDF
                  </Button>
                </motion.div>
              </motion.div>
            </div>
          </GlassCard>
        </div>
      </section>

      {/* ===== RECENT WRITINGS ===== */}
      <section className="py-20 md:py-28">
        <div className="container">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-80px" }}
            className="text-center mb-14"
          >
            <GlassCard variant="light" className="inline-block px-8 py-4 mb-6">
              <motion.p
                variants={fadeUp}
                custom={0}
                className="text-gold-warm text-sm uppercase tracking-[0.2em] mb-2"
              >
                Writings
              </motion.p>
              <motion.h2
                variants={fadeUp}
                custom={1}
                className="text-3xl md:text-4xl text-emerald-deep"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Recent Thoughts
              </motion.h2>
            </GlassCard>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {recentPosts.map((post, i) => (
              <motion.div
                key={post.slug}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: "-60px" }}
                variants={scaleIn}
              >
                <Link href={`/blog/${post.slug}`}>
                  <GlassCard variant="medium" className="h-full hover:bg-white/85 transition-all group overflow-hidden hover:shadow-xl hover:-translate-y-1 duration-300">
                    {post.image && (
                      <div className="w-full h-40 overflow-hidden">
                        <img
                          src={post.image}
                          alt={post.title}
                          className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700 ease-out"
                          loading="lazy"
                        />
                      </div>
                    )}
                    <div className="p-6 flex flex-col h-full">
                      <p className="text-gold-warm text-sm font-semibold uppercase tracking-wider mb-2">
                        {post.category.replace(/-/g, " ")}
                      </p>
                      <h3
                        className="text-lg text-emerald-deep mb-3 group-hover:text-gold-warm transition-colors line-clamp-2"
                        style={{ fontFamily: "'DM Serif Display', serif" }}
                      >
                        {post.title}
                      </h3>
                      <p className="text-foreground/75 leading-relaxed flex-1 line-clamp-3">
                        {post.excerpt}
                      </p>
                      <div className="mt-4 flex items-center gap-2 text-emerald-deep text-sm font-medium group-hover:text-gold-warm transition-colors">
                        Read more
                        <ArrowRight className="w-3.5 h-3.5" />
                      </div>
                    </div>
                  </GlassCard>
                </Link>
              </motion.div>
            ))}
          </div>

          <div className="text-center mt-10">
            <Link href="/blog">
              <Button variant="outline" className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream h-11 px-6 bg-white/60 backdrop-blur-sm">
                All Writings
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* ===== CTA ===== */}
      <section className="py-20 md:py-28 pb-32">
        <div className="container max-w-3xl">
          <GlassCard variant="heavy" className="p-8 md:p-12 text-center">
            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
            >
              <motion.h2
                variants={fadeUp}
                custom={0}
                className="text-3xl md:text-4xl text-emerald-deep mb-6"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Want to Build Something Together?
              </motion.h2>
              <motion.p
                variants={fadeUp}
                custom={1}
                className="text-foreground/80 mb-10 leading-relaxed max-w-xl mx-auto text-base md:text-lg"
              >
                Whether you're designing a regenerative village economy or looking to
                reclaim your health... I'd love to explore how we can work together.
              </motion.p>
              <motion.div
                variants={fadeUp}
                custom={2}
                className="flex flex-col sm:flex-row gap-4 justify-center"
              >
                <Link href="/contact">
                  <Button
                    size="lg"
                    className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream font-semibold px-8 h-12 text-base w-full sm:w-auto"
                  >
                    Start a Conversation
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>
                <Link href="/work-with-me">
                  <Button
                    size="lg"
                    variant="outline"
                    className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream px-8 h-12 text-base w-full sm:w-auto"
                  >
                    Learn More
                  </Button>
                </Link>
              </motion.div>
            </motion.div>
          </GlassCard>
        </div>
      </section>
    </ParallaxPage>

    {/* ===== BOOK DOWNLOAD MODAL ===== */}
    <AnimatePresence>
      {showBookModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          onClick={() => setShowBookModal(false)}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="relative bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl max-w-lg w-full p-6 md:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowBookModal(false)}
              className="absolute top-4 right-4 text-foreground/40 hover:text-foreground/70 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center mb-6">
              <BookOpen className="w-10 h-10 text-gold-warm mx-auto mb-3" />
              <h3
                className="text-2xl md:text-3xl text-emerald-deep mb-2"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Choose Your Edition
              </h3>
              <p className="text-foreground/60 text-sm">
                A Day in the Life of a ReGen NeighborGood
              </p>
            </div>

            <div className="space-y-4">
              {/* Children's Book */}
              <a
                href={BOOK_CHILDRENS}
                target="_blank"
                rel="noopener noreferrer"
                className="block group"
              >
                <div className="border-2 border-sage-light/60 rounded-xl p-5 hover:border-gold-warm hover:bg-gold-warm/5 transition-all">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-full bg-gold-warm/15 flex items-center justify-center shrink-0">
                      <Sparkles className="w-6 h-6 text-gold-warm" />
                    </div>
                    <div className="flex-1">
                      <h4 className="text-lg font-semibold text-emerald-deep group-hover:text-gold-warm transition-colors">
                        Illustrated Children's Edition
                      </h4>
                      <p className="text-foreground/60 text-sm mt-1">
                        A playful, image-rich version with watercolor illustrations on every page. Great for sharing the vision with all ages.
                      </p>
                      <p className="text-gold-warm text-xs font-medium mt-2 flex items-center gap-1">
                        <Download className="w-3.5 h-3.5" />
                        44 pages, illustrated PDF
                      </p>
                    </div>
                  </div>
                </div>
              </a>

              {/* Full Version */}
              <a
                href={BOOK_FULL}
                target="_blank"
                rel="noopener noreferrer"
                className="block group"
              >
                <div className="border-2 border-sage-light/60 rounded-xl p-5 hover:border-emerald-deep hover:bg-emerald-deep/5 transition-all">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-full bg-emerald-deep/15 flex items-center justify-center shrink-0">
                      <BookMarked className="w-6 h-6 text-emerald-deep" />
                    </div>
                    <div className="flex-1">
                      <h4 className="text-lg font-semibold text-emerald-deep group-hover:text-gold-warm transition-colors">
                        Complete Edition
                      </h4>
                      <p className="text-foreground/60 text-sm mt-1">
                        The full manuscript with all the detail, philosophy, and world-building. Alternating illustrated and text pages for an immersive read.
                      </p>
                      <p className="text-emerald-deep text-xs font-medium mt-2 flex items-center gap-1">
                        <Download className="w-3.5 h-3.5" />
                        46 pages, full text + illustrations PDF
                      </p>
                    </div>
                  </div>
                </div>
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </>
  );
}
