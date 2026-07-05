/*
 * Home page: Multi-section parallax background (aerial village > food forest > soil hyphae).
 * Glassmorphic cards. Rye's voice. No em-dashes. No LLM patterns.
 * Design: "Forest clearing in midday sun" warm editorial solarpunk.
 */

import { useState, useEffect } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { ArrowRight, BookOpen, Heart, Sprout, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";
import LiveGameStrip from "@/components/LiveGameStrip";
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
const BG_DESKTOP = "/storage/multiplayer/legacy/pOzOblpFJJtcclZl.jpg";
const BG_MOBILE = "/storage/multiplayer/legacy/qxoCRCgrXVcVrjMD.jpg";

const PROFILE = "/storage/multiplayer/legacy/tvFSvySAwRPseRkd.png";
const VILLAGE = "/storage/multiplayer/legacy/pCByqDVmfpRgbzjE.png";

/* Official org icons */
const HEART_LOGO = "/storage/multiplayer/legacy/QMRFftMcDTGauKFC.jpg";
const SEEDS_ICON = "/storage/multiplayer/legacy/pfLHdeoqhwFlZTQS.png";
const HYPHA_ICON = "/storage/multiplayer/legacy/QaCSHGUgdkQrNwdk.jpg";
const REGENCIVICS_ICON = "/storage/multiplayer/legacy/kUfzmyzTMplHLABt.png";

const journeyItems = [
  {
    year: "2014 - 2017",
    title: "The Heart Collaborative",
    desc: "The first campaign. A holistic cooperative built on HEART ethics: Holism, Ecocentrism, Altruism, Regenerative, Transformative. The laboratory where the rules of every later Game got their first playtest.",
    icon: Heart,
    logo: HEART_LOGO,
  },
  {
    year: "2017 - 2021",
    title: "SEEDS",
    desc: "A regenerative economy played across the world. We redesigned money as a game mechanic that rewards healing soil, communities, and watersheds instead of extracting from them.",
    icon: Sprout,
    logo: SEEDS_ICON,
  },
  {
    year: "2019 - 2021",
    title: "Hypha",
    desc: "The coordination engine. Tools that let hundreds of contributors run organizations with no bosses: proposals, roles, and consent in place of hierarchy.",
    icon: Users,
    logo: HYPHA_ICON,
  },
  {
    year: "2026 - Present",
    title: "ReGen Civics",
    desc: "The current campaign. Back from the fatherhood sabbatical and building civic infrastructure with the SEEDS and Hypha toolkits, so land projects can design village economies and play them for real.",
    icon: Sprout,
    logo: REGENCIVICS_ICON,
  },
];


export default function Home() {
  const recentPosts = blogPosts.slice(0, 3);
  const [isMobile, setIsMobile] = useState(false);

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
          description: "Designer of multiplayer Games for Earth: regenerative economies, village economies, and decentralized governance. Holistic health coach and father.",
          image: `https://multiplayer.earth${PROFILE}`,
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
            "https://regencivics.earth",
            "https://www.youtube.com/@SEEDSRegenerativeEconomies",
          ],
          founder: [
            { "@type": "Organization", name: "The Heart Collaborative" },
            { "@type": "Organization", name: "SEEDS", url: "https://joinseeds.earth" },
            { "@type": "Organization", name: "ReGen Civics", url: "https://regencivics.earth" },
          ],
        },
        {
          "@type": "ProfilePage",
          name: "multiplayer.earth - Multiplayer Games for Earth",
          description: "The home of Rye (Rieki) Cordon. Multiplayer Games for Earth: love-based civilizations, village economies, and quests that heal.",
          mainEntity: { "@id": "#rye-cordon" },
        },
        {
          "@type": "WebSite",
          name: "multiplayer.earth",
          url: "https://multiplayer.earth",
          description: "Multiplayer Games for Earth. Rye Cordon designs love-based civilizations where coordinating life and healing is fun.",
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
            A Game Worth Playing
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.8 }}
            className="text-3xl sm:text-4xl md:text-5xl lg:text-7xl text-cream leading-tight mb-6"
            style={{ fontFamily: "'DM Serif Display', serif" }}
          >
            Multiplayer Games
            <br />
            for Earth
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7, duration: 0.7 }}
            className="text-cream/90 max-w-xl mx-auto mb-10 leading-relaxed"
            style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.35rem" }}
          >
            I'm Rye Cordon. I design Games where coordinating life and healing
            is fun: love-based civilizations, village economies, and quests
            that turn neighbors into players on the same team.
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
                Play With Me
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </Link>
            <Link href="/book">
              <Button
                size="lg"
                className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream font-semibold px-6 sm:px-8 h-12 sm:h-13 text-base w-full sm:w-auto"
              >
                <BookOpen className="w-4 h-4 mr-2" />
                Read the Free Book
              </Button>
            </Link>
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
                  Who's Playing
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
                    I'm a game designer for real life. For over a decade I've been
                    chasing one question:
                    <em> what would our systems look like if playing them healed us and our Earth?</em>
                  </p>
                  <p>
                    Chasing it, I founded <strong>The Heart Collaborative</strong>,
                    co-created <strong>SEEDS</strong> (a regenerative economy played by
                    thousands of citizens around the world), and helped build{" "}
                    <strong>Hypha</strong> (coordination tools for organizations that run
                    without bosses).
                  </p>
                  <p>
                    Then I took the deepest quest of my life: four years focused on raising
                    my children. I came back with more clarity than I left with. Now I
                    facilitate <strong>ReGen Civics</strong> and help land projects design
                    their infinite Games.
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
                A Decade of Games for Earth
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
                <span className="text-emerald-deep font-semibold">$20M+</span> moved toward regeneration.{" "}
                <span className="text-emerald-deep font-semibold">4 organizations</span> founded in{" "}
                <span className="text-emerald-deep font-semibold">a decade</span> of play.
              </p>
            </GlassCard>
          </motion.div>
        </div>
      </section>

      {/* ===== LIVE GAME STRIP ===== */}
      <LiveGameStrip />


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
                  The Book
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
                  Spend one day inside a neighborhood designed for life. Sunrise
                  garden walks, a school that looks like a forest, a market that
                  runs on gratitude, a fire ceremony under the stars. This
                  illustrated book is the clearest picture I can paint of the
                  world these Games build.
                </motion.p>
                <motion.div variants={fadeUp} custom={4}>
                  <Link href="/book">
                    <Button
                      size="lg"
                      className="bg-gold-warm hover:bg-gold-warm/90 text-cream font-semibold px-10 h-12 text-base"
                    >
                      <BookOpen className="w-5 h-5 mr-2" />
                      Read It Free
                    </Button>
                  </Link>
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
                Ready to Play?
              </motion.h2>
              <motion.p
                variants={fadeUp}
                custom={1}
                className="text-foreground/80 mb-10 leading-relaxed max-w-xl mx-auto text-base md:text-lg"
              >
                Maybe you steward land and want a village economy that actually
                works. Maybe your health needs a full reset. Maybe you want this
                story on your stage. Tell me what you're playing for.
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
                    Start Your Quest
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>
                <Link href="/work-with-me">
                  <Button
                    size="lg"
                    variant="outline"
                    className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream px-8 h-12 text-base w-full sm:w-auto"
                  >
                    See How We Play
                  </Button>
                </Link>
              </motion.div>
            </motion.div>
          </GlassCard>
        </div>
      </section>
    </ParallaxPage>
    </>
  );
}
