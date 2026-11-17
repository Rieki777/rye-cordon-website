/*
 * Journey page: Multi-section parallax bg (regen village > soil hyphae).
 * Glassmorphic timeline cards. Official org icons. SEEDS concept art gallery.
 * YouTube embeds. Written in Rye's voice. No em-dashes.
 */

import { useState, useRef, useEffect } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { Heart, Sprout, Users, Globe, ExternalLink, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";
import Lightbox from "@/components/Lightbox";

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.1, duration: 0.5, ease: "easeOut" as const },
  }),
};

const slideInLeft = {
  hidden: { opacity: 0, x: -50 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.6, ease: "easeOut" as const },
  },
};

/* Single cohesive background: village > food forest > soil hyphae */
const BG_IMAGE = "/storage/multiplayer/legacy/dTMcristwoqWhtRL.jpg";

/* Official org icons */
const HEART_LOGO = "/storage/multiplayer/legacy/QMRFftMcDTGauKFC.jpg";
const SEEDS_ICON = "/storage/multiplayer/legacy/pfLHdeoqhwFlZTQS.png";
const HYPHA_ICON = "/storage/multiplayer/legacy/QaCSHGUgdkQrNwdk.jpg";
const REGENCIVICS_ICON = "/storage/multiplayer/legacy/kUfzmyzTMplHLABt.png";

/* SEEDS concept art */
const SEEDS_ART = [
  { src: "/storage/multiplayer/legacy/RDkAhLQDZBrUQpuk.jpg", alt: "SEEDS Forest Logo" },
  { src: "/storage/multiplayer/legacy/VehvzGPGLJKWyUxX.jpg", alt: "SEEDS Village Concept" },
  { src: "/storage/multiplayer/legacy/LaGaarzvjhAPrdwr.jpg", alt: "SEEDS Landscape Vision" },
  { src: "/storage/multiplayer/legacy/prwSTqZyuBaIUqyc.jpg", alt: "SEEDS Emerald Baya" },
  { src: "/storage/multiplayer/legacy/bQqjjojzxCSPyKos.jpg", alt: "SEEDS Bamboo Architecture" },
];

/* The original deep-dive PDFs were lost with the Manus CDN. Until they're
 * rebuilt (see docs/BOOK-REDESIGN-PLAN.md pipeline), link to the living
 * canonical sources instead. */
const SEEDS_GUIDE_URL =
  "https://explore.joinseeds.earth/1.-seeds-foundations-start-here/2.-the-seeds-guide/";
const HYPHA_HANDBOOK_URL =
  "https://docs.google.com/document/d/1hFJPe1N0yyntJ9g-iQFvhtf9j2pDsxmmG-ufxqnAt5g/edit?usp=sharing";
const REGEN_CIVICS_URL = "https://regencivics.earth";

const timeline = [
  {
    period: "2012 - 2014",
    title: "The Awakening",
    icon: Globe,
    logo: null,
    content: [
      "After serving in the United States Marine Corps, I set off on a path of self-discovery that took me across the globe. Living in Guatemala, Bali, and intentional communities along the way, I immersed myself in permaculture, natural building, and indigenous wisdom traditions.",
      "Somewhere in those years I saw it clearly: human systems can be designed to work with nature. Once I saw that, I couldn't unsee it. Everything since has been building toward it.",
    ],
    link: null,
    website: null,
    conceptArt: null,
  },
  {
    period: "2014 - 2017",
    title: "The Heart Collaborative",
    icon: Heart,
    logo: HEART_LOGO,
    content: [
      "I founded The Heart Collaborative as a holistic cooperative built on HEART-centric ethics: Holism, Ecocentrism, Altruism, Regenerative, and Transformative.",
      "It became the laboratory for my ideas about regenerative community design. We explored how groups of people could organize around shared values of ecological stewardship and mutual care, and it laid the groundwork for the NeighborGood concept: a blueprint for communities designed to thrive in harmony with nature.",
    ],
    link: null,
    website: null,
    conceptArt: null,
  },
  {
    period: "2017 - 2021",
    title: "SEEDS: Sowing the Regenerative Renaissance",
    icon: Sprout,
    logo: SEEDS_ICON,
    content: [
      "SEEDS became my most ambitious Game. A complete regenerative economic system designed to reward ecological stewardship and community building.",
      "As co-founder and lead architect, I designed the economic model, governance systems, and community frameworks that drew 10,000+ players worldwide. SEEDS proved a currency can reward regeneration: universal basic income, funding for regenerative projects, and real economic rewards for people healing their communities and ecosystems.",
      "The movement produced a library of educational content, community tools, and a global network of regenerative practitioners. There's so much more to this story.",
    ],
    link: { label: "Read the SEEDS Guide", url: SEEDS_GUIDE_URL },
    website: "https://joinseeds.earth",
    conceptArt: SEEDS_ART,
  },
  {
    period: "2019 - 2021",
    title: "Hypha DAO: Going Long on Civilization",
    icon: Users,
    logo: HYPHA_ICON,
    content: [
      "While building SEEDS we hit a wall every movement hits: you can't run a regenerative economy with extractive governance. So we built Hypha.",
      "Hypha is a decentralized organization that operates like a healthy ecosystem, with distributed intelligence, transparent governance, and compensation set by the community instead of a hierarchy.",
      "It coordinated hundreds of contributors across dozens of countries using consent-based decisions and role-based pay, and it proved organizations can thrive without traditional management.",
    ],
    link: { label: "Read the Hypha Handbook", url: HYPHA_HANDBOOK_URL },
    website: "https://hypha.earth",
    conceptArt: null,
  },
  {
    period: "2022 - 2025",
    title: "The Fatherhood Sabbatical",
    icon: Heart,
    logo: null,
    content: [
      "Becoming a father changed the scale of the question. I stepped away from public work to raise my children with presence, intention, and love.",
      "Parenthood taught me what regenerative civilization means at the most intimate scale. It lives in daily rhythms, in the patience growth demands, and in the truth that whatever world we build has to work for families and children first. I count these as the most regenerative years of my life.",
    ],
    link: null,
    website: null,
    conceptArt: null,
  },
  {
    period: "2026 - Present",
    title: "ReGen Civics: The Return",
    icon: Sprout,
    logo: REGENCIVICS_ICON,
    content: [
      "Now I'm back with renewed purpose and deeper clarity. ReGen Civics is the synthesis of everything I've learned.",
      "ReGen Civics collaborates closely with Hypha and SEEDS, using the platforms, protocols, and communities we built together to serve a new mission. I'm not rejoining those organizations; I'm picking up where I left off with their tools in hand.",
      "The work combines regenerative economics from SEEDS, decentralized governance from Hypha, community design from the NeighborGood blueprint, and the grounded wisdom of fatherhood. The focus: helping land projects and communities design their village economies and make the shift from extractive to regenerative systems.",
    ],
    link: { label: "Visit ReGen Civics", url: REGEN_CIVICS_URL },
    website: "https://regencivics.earth",
    conceptArt: null,
  },
];

/* The world shifts as you travel the decade. Each chapter has an era tint;
 * the atmosphere behind the story eases from one to the next as you scroll. */
const eras = [
  { name: "The search", tint: "56, 92, 122" }, // Awakening: pre-dawn teal
  { name: "The first circle", tint: "168, 96, 82" }, // Heart: warm rose
  { name: "The living economy", tint: "72, 138, 84" }, // SEEDS: green growth
  { name: "The network", tint: "182, 142, 62" }, // Hypha: gold mycelium
  { name: "The quiet years", tint: "158, 130, 98" }, // Fatherhood: warm hush
  { name: "The synthesis", tint: "60, 132, 104" }, // ReGen Civics: emerald + gold
];

const youtubeVideos = [
  { id: "WXWBSffxT88", title: "What is SEEDS?", views: "9.9K" },
  { id: "h2K_f-E4hJM", title: "A Brief History of SEEDS & The Regenerative Renaissance", views: "237" },
  { id: "A4wkSnXnNdU", title: "How to do a DHO/DAO: Guide for New Paradigm Organizations", views: "3.6K" },
  { id: "rJolxcG7lj4", title: "Journey to Regenerative Civilizations", views: "3.5K" },
  { id: "QoPxiz0iq50", title: "What If We Owned Our Financial System Directly?", views: "2.8K" },
  { id: "2I5GCXk5igY", title: "SEEDS: A New Currency Rewarding Good Deeds", views: "1.7K" },
  { id: "ybuzVmtQ4Rw", title: "Enter the Regenerative Renaissance", views: "1.7K" },
  { id: "3MounsvZFPk", title: "Global Green New Deal!", views: "1.6K" },
];

export default function Journey() {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const openLightbox = (index: number) => {
    setLightboxIndex(index);
    setLightboxOpen(true);
  };

  // Which chapter owns the viewport right now. Drives the era atmosphere.
  const [activeEra, setActiveEra] = useState(0);
  const chapterRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        // Pick the most-visible chapter as the active era.
        let best = -1;
        let bestRatio = 0;
        entries.forEach((entry) => {
          const idx = Number((entry.target as HTMLElement).dataset.era);
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            best = idx;
          }
        });
        if (best >= 0) setActiveEra(best);
      },
      { rootMargin: "-35% 0px -35% 0px", threshold: [0.1, 0.5, 1] }
    );
    chapterRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // The timeline path fills as you travel it.
  const timelineRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: timelineRef,
    offset: ["start 60%", "end 60%"],
  });
  const pathScale = useTransform(scrollYProgress, [0, 1], [0, 1]);

  const eraTint = eras[activeEra].tint;

  return (
    <ParallaxPage bgImage={BG_IMAGE} speed={0.3} overlay="rgba(255,255,255,0.08)" bottomColor="#3d2a1a">
      {/* Era atmosphere: the world around the story shifts as you travel the
          decade, easing from one era's light to the next. */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none day-arc-fade"
        style={{
          zIndex: 1,
          background: `radial-gradient(130% 100% at 50% 12%, rgba(${eraTint}, 0.26) 0%, rgba(${eraTint}, 0.12) 40%, transparent 72%)`,
        }}
      />
      {/* Hero */}
      <section className="pt-28 pb-16 md:pt-36 md:pb-20">
        <div className="container">
          <GlassCard variant="light" className="p-8 md:p-12 text-center max-w-3xl mx-auto">
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-gold-warm text-sm uppercase tracking-[0.2em] mb-3"
            >
              The Full Story
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="text-3xl md:text-5xl text-emerald-deep mb-6"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              How the Game Found Me
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6 }}
              className="text-foreground/85 leading-relaxed max-w-2xl mx-auto text-base md:text-lg"
            >
              From the Marine Corps to permaculture villages in Guatemala and
              Bali. From a small holistic cooperative to economies played by
              10,000+ citizens. Here's the whole run, level by level.
            </motion.p>
          </GlassCard>
        </div>
      </section>

      {/* Timeline */}
      <section className="pb-20">
        <div className="container max-w-4xl">
          <div className="relative" ref={timelineRef}>
            {/* Faint full-length track */}
            <div className="absolute left-4 md:left-8 top-0 bottom-0 w-0.5 bg-gold-warm/20" />
            {/* Gold path that fills as you travel the decade */}
            <motion.div
              className="absolute left-4 md:left-8 top-0 bottom-0 w-0.5 bg-gold-warm origin-top"
              style={{ scaleY: pathScale }}
            />

            <div className="space-y-8 md:space-y-12">
              {timeline.map((item, idx) => (
                <motion.div
                  key={item.title}
                  ref={(el) => { chapterRefs.current[idx] = el; }}
                  data-era={idx}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, margin: "-80px" }}
                  variants={slideInLeft}
                  className="relative pl-12 md:pl-20"
                >
                  {/* Timeline dot with pulse */}
                  <motion.div
                    className="absolute left-2 md:left-6 top-8 w-5 h-5 rounded-full bg-gold-warm border-4 border-white/80 shadow-md z-10"
                    initial={{ scale: 0 }}
                    whileInView={{ scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.3, type: "spring", stiffness: 300, damping: 15 }}
                  />

                  <GlassCard variant="heavy" className="p-6 md:p-8">
                    <div className="flex items-center gap-3 mb-4">
                      {item.logo ? (
                        <img
                          src={item.logo}
                          alt={item.title}
                          className="w-10 h-10 md:w-12 md:h-12 object-contain rounded-lg"
                        />
                      ) : (
                        <div className="w-10 h-10 md:w-12 md:h-12 rounded-lg bg-sage-light/80 flex items-center justify-center">
                          <item.icon className="w-5 h-5 text-emerald-deep" />
                        </div>
                      )}
                      <div>
                        <p className="text-gold-warm text-sm font-semibold">{item.period}</p>
                        <h2
                          className="text-xl md:text-2xl text-emerald-deep"
                          style={{ fontFamily: "'DM Serif Display', serif" }}
                        >
                          {item.title}
                        </h2>
                        <p
                          className="text-xs uppercase tracking-[0.18em] mt-1 font-semibold"
                          style={{ color: `rgb(${eras[idx].tint})` }}
                        >
                          Level {idx + 1} · {eras[idx].name}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 text-foreground/85 leading-relaxed text-base md:text-lg">
                      {item.content.map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                    </div>

                    {/* SEEDS Concept Art Gallery */}
                    {item.conceptArt && (
                      <div className="mt-6">
                        <p className="text-gold-warm text-sm uppercase tracking-wider font-semibold mb-3">
                          SEEDS Concept Art & Community Visuals
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {item.conceptArt.map((art, i) => (
                            <motion.div
                              key={i}
                              initial={{ opacity: 0, scale: 0.9 }}
                              whileInView={{ opacity: 1, scale: 1 }}
                              viewport={{ once: true }}
                              transition={{ delay: i * 0.1 }}
                              className="rounded-lg overflow-hidden shadow-md aspect-square cursor-pointer group relative"
                              onClick={() => openLightbox(i)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') openLightbox(i); }}
                              aria-label={`View ${art.alt} full screen`}
                            >
                              <img
                                src={art.src}
                                alt={art.alt}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                loading="lazy"
                              />
                              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-300 flex items-center justify-center">
                                <ZoomIn className="w-8 h-8 text-white opacity-0 group-hover:opacity-100 transition-opacity duration-300 drop-shadow-lg" />
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-3 mt-4">
                      {item.link && (
                        <a href={item.link.url} target="_blank" rel="noopener noreferrer">
                          <Button size="sm" variant="outline" className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream text-xs">
                            {item.link.label}
                          </Button>
                        </a>
                      )}
                      {item.website && (
                        <a href={item.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-emerald-deep hover:text-gold-warm transition-colors text-sm font-medium">
                          Visit Website <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </GlassCard>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* YouTube Videos */}
      <section className="py-20 md:py-28">
        <div className="container">
          <GlassCard variant="heavy" className="p-6 md:p-10">
            <div className="text-center mb-10">
              <p className="text-gold-warm text-sm uppercase tracking-[0.2em] mb-3">
                Video Stories
              </p>
              <h2
                className="text-3xl md:text-4xl text-emerald-deep"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                SEEDS in Motion
              </h2>
              <p className="text-foreground/80 mt-3 max-w-xl mx-auto text-lg">
                Some of the video work from the SEEDS movement. These capture the vision,
                the technology, and the real people making it happen.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Featured video */}
              <div className="md:col-span-2">
                <div className="aspect-video rounded-xl overflow-hidden shadow-lg">
                  <iframe
                    src={`https://www.youtube.com/embed/${youtubeVideos[0].id}`}
                    title={youtubeVideos[0].title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full"
                    loading="lazy"
                  />
                </div>
                <p className="text-center mt-3 text-emerald-deep font-medium">{youtubeVideos[0].title}</p>
              </div>

              {/* Documentary teaser - second prominent video */}
              <div className="md:col-span-2">
                <div className="aspect-video rounded-xl overflow-hidden shadow-lg">
                  <iframe
                    src={`https://www.youtube.com/embed/${youtubeVideos[1].id}`}
                    title={youtubeVideos[1].title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full"
                    loading="lazy"
                  />
                </div>
                <p className="text-center mt-3 text-emerald-deep font-medium">{youtubeVideos[1].title}</p>
                <p className="text-center mt-1 text-foreground/65">Documentary teaser from the dStudio DAO</p>
              </div>

              {/* Other videos */}
              {youtubeVideos.slice(2).map((video, i) => (
                <motion.div
                  key={video.id}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1, duration: 0.5 }}
                  className="card-lift"
                >
                  <div className="aspect-video rounded-xl overflow-hidden shadow-md">
                    <iframe
                      src={`https://www.youtube.com/embed/${video.id}`}
                      title={video.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full"
                      loading="lazy"
                    />
                  </div>
                  <p className="text-center mt-2 text-foreground/80">{video.title}</p>
                </motion.div>
              ))}
            </div>
          </GlassCard>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 md:py-20 pb-32">
        <div className="container max-w-3xl">
          <GlassCard variant="heavy" className="p-8 md:p-12 text-center">
            <h2
              className="text-2xl md:text-3xl text-emerald-deep mb-4"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              Want In?
            </h2>
            <p className="text-foreground/85 mb-8 max-w-lg mx-auto text-lg">
              If any level of this story sounds like the Game you want to play,
              for your land, your community, or your own health, reach out.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href="/contact">
                <Button size="lg" className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream font-semibold px-8 h-12 text-base w-full sm:w-auto">
                  Start Your Quest
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </Link>
              <Link href="/work-with-me">
                <Button size="lg" variant="outline" className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream px-8 h-12 text-base w-full sm:w-auto">
                  See the Offerings
                </Button>
              </Link>
            </div>
          </GlassCard>
        </div>
      </section>
      {/* Lightbox */}
      {lightboxOpen && (
        <Lightbox
          images={SEEDS_ART}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </ParallaxPage>
  );
}
