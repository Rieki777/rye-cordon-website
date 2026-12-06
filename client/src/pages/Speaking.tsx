/*
 * Speaking & Media page. Topics, formats, past appearances, and booking CTA.
 * Rye's voice. No em-dashes. Mobile-first.
 */

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Mic, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";
import SpeakerKit from "@/components/speaking/SpeakerKit";
import { TALKS } from "@/components/speaking/speakerData";
import "@/styles/speaking.css";

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.1, duration: 0.5, ease: "easeOut" as const },
  }),
};

const BG = "/images/bg/paper-sky.webp";

const VIDEO = { id: "XkWgO7bLJxA", title: "Co-Creating a Global Renaissance - Rye Cordon" };

/* The talk loads nothing from YouTube until you press play. */
function VideoFacade() {
  const [playing, setPlaying] = useState(false);
  // drawn at about 650 wide: the 640 px picture when the video has one (the 480 px one would be stretched)
  const [noHd, setNoHd] = useState(false);
  const player = useRef<HTMLIFrameElement>(null);
  // the play button is gone once pressed: keyboard focus moves to the player that replaced it, once
  useEffect(() => {
    if (playing) player.current?.focus();
  }, [playing]);
  if (playing) {
    return (
      <iframe
        ref={player}
        src={`https://www.youtube-nocookie.com/embed/${VIDEO.id}?autoplay=1&rel=0`}
        title={VIDEO.title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="absolute inset-0 w-full h-full"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      aria-label={`Play video: ${VIDEO.title}`}
      className="group absolute inset-0 w-full h-full bg-[#24261d] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-[#2f5236]"
    >
      <img
        src={`https://i.ytimg.com/vi/${VIDEO.id}/${noHd ? "hqdefault" : "sddefault"}.jpg`}
        alt=""
        loading="lazy"
        decoding="async"
        width={noHd ? 480 : 640}
        height={noHd ? 360 : 480}
        onError={() => setNoHd(true)}
        onLoad={(e) => { if (e.currentTarget.naturalWidth <= 120) setNoHd(true); }}
        className="absolute inset-0 w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
      />
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center w-16 h-16 md:w-20 md:h-20 rounded-full bg-[#2f5236] text-[#f8f2e3] border-[1.5px] border-[#f8f2e3] shadow-lg group-hover:scale-105 transition-transform">
        <Play className="w-7 h-7 md:w-8 md:h-8 ml-1" fill="currentColor" aria-hidden="true" />
      </span>
    </button>
  );
}

const topics = TALKS;

const formats = [
  { title: "Keynote", duration: "30-60 min", description: "Conference main stage or opening/closing keynote" },
  { title: "Workshop", duration: "2-4 hours", description: "Interactive deep-dive with exercises and group work" },
  { title: "Panel", duration: "45-90 min", description: "Moderated discussion with other speakers" },
  { title: "Podcast / Interview", duration: "30-90 min", description: "Conversational format for media appearances" },
  { title: "Multi-Day Intensive", duration: "2-5 days", description: "Immersive retreat-style learning experience" },
];

// JSON-LD structured data for search engines
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Person",
      "@id": "https://multiplayer.earth/#rye-cordon",
      name: "Rye (Rieki) Cordon",
      jobTitle: "Game designer for regenerative villages",
      description: "Game designer for regenerative villages, holistic health coach and speaker, with 15 years of building cryptocurrency systems, decentralized governance and village economies.",
      knowsAbout: [
        "Cryptocurrency Design",
        "Regenerative Economics",
        "Decentralized Governance",
        "Village Economy Design",
        "Holistic Health",
        "Permaculture",
      ],
      sameAs: [
        "https://www.linkedin.com/in/rieki-cordon777/",
        "https://regencivics.earth",
      ],
    },
    {
      "@type": "WebPage",
      name: "Speaking & Media - Rye Cordon",
      description: "Book Rye (Rieki) Cordon to speak about cryptocurrency, regenerative economics, decentralized governance, village design, and holistic health.",
      url: "https://multiplayer.earth/speaking",
      mainEntity: { "@id": "https://multiplayer.earth/#rye-cordon" },
    },
  ],
};

export default function Speaking() {
  // Inject JSON-LD into document head
  useEffect(() => {
    // the header sits on solid paper on this page so the nav reads over the forest
    document.documentElement.classList.add("mpe-speaking");
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonLd);
    script.id = "speaking-jsonld";
    document.head.appendChild(script);
    return () => {
      document.documentElement.classList.remove("mpe-speaking");
      const existing = document.getElementById("speaking-jsonld");
      if (existing) existing.remove();
    };
  }, []);

  return (
    <ParallaxPage bgImage={BG} speed={0.2} overlay="rgba(255,255,255,0.15)">
      {/* Hero */}
      <section className="pt-28 pb-16 md:pt-36 md:pb-24">
        <div className="container max-w-3xl lg:max-w-6xl text-center lg:text-left">
          <motion.div initial="hidden" animate="visible" className="lg:grid lg:grid-cols-[1.1fr_1fr] lg:gap-10 lg:items-center">
            <motion.figure variants={fadeUp} custom={0} className="mb-8 lg:mb-0">
              <img
                src="/images/rye-speaking.webp"
                srcSet="/images/rye-speaking-sm.webp 720w, /images/rye-speaking.webp 1440w"
                sizes="(min-width: 1024px) 620px, (min-width: 768px) 768px, 100vw"
                width="1440"
                height="966"
                alt="Rye on stage with a microphone, beside a slide that asks the room whether our dominant systems are meeting all their needs"
                className="w-full rounded-[10px] border-[1.5px] border-[#24261d] shadow-[8px_10px_0_rgba(201,184,143,0.95)] object-cover"
                fetchPriority="high"
              />
              <figcaption className="sp-paper inline-block mt-4 px-4 py-1 text-[#2c6464] -rotate-1" style={{ fontFamily: "'Caveat', cursive", fontSize: "1.45rem" }}>
                <Mic className="inline w-4 h-4 mr-1.5 -mt-1" aria-hidden="true" />
                asking a room the question every game I design starts from
              </figcaption>
            </motion.figure>
            <div className="sp-paper px-5 py-7 md:px-10 md:py-9">
            <motion.h1
              variants={fadeUp}
              custom={1}
              className="text-3xl md:text-4xl lg:text-5xl text-[#2f5236] mb-4"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              Speaking & Media
            </motion.h1>
            <motion.p
              variants={fadeUp}
              custom={2}
              className="text-[#24261d] max-w-xl mx-auto lg:mx-0 leading-relaxed mb-8"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.35rem" }}
            >
              I speak about governance, coordination, and how to design infinite
              Games for whatever beautiful thing you're trying to coordinate
              humans to do. All of it comes from a decade of building real
              systems with real communities across our Earth.
            </motion.p>
            <motion.div variants={fadeUp} custom={3}>
              <Button
                asChild
                size="lg"
                className="bg-[#2f5236] hover:bg-[#2f5236]/90 text-[#f8f2e3] font-semibold px-8 h-12 text-base"
              >
                <Link href="/contact?path=stage">
                  Book Me to Speak
                  <ArrowRight className="w-4 h-4 ml-2" aria-hidden="true" />
                </Link>
              </Button>
            </motion.div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Featured Talk */}
      <section className="py-16 md:py-24">
        <div className="container max-w-3xl">
          <div className="text-center mb-8">
            <GlassCard variant="light" className="inline-block px-8 py-4">
              <h2
                className="text-3xl md:text-4xl text-emerald-deep"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                See Me in Action
              </h2>
            </GlassCard>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >
            <GlassCard variant="heavy" className="p-4 md:p-6">
              <div className="relative w-full aspect-video rounded-lg overflow-hidden">
                <VideoFacade />
              </div>
              <div className="mt-4 text-center">
                <h3
                  className="text-lg text-emerald-deep mb-1"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  Co-Creating a Global Renaissance
                </h3>
                <p
                  className="text-foreground/75 text-sm"
                  style={{ fontFamily: "'Cormorant Garamond', serif" }}
                >
                  The Conscious Society, Ubud, Bali
                </p>
              </div>
            </GlassCard>
          </motion.div>
        </div>
      </section>

      {/* Speaker kit: bios, photos, one-sheet, dates */}
      <SpeakerKit />

      {/* Topics */}
      <section className="py-16 md:py-24">
        <div className="container max-w-4xl">
          <div className="text-center mb-12">
            <GlassCard variant="light" className="inline-block px-8 py-4">
              <h2
                className="text-3xl md:text-4xl text-emerald-deep"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Talk Topics
              </h2>
            </GlassCard>
          </div>

          <div className="space-y-4">
            {topics.map((topic, i) => {
              const Icon = topic.icon;
              return (
                <motion.div
                  key={topic.title}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ delay: i * 0.08, duration: 0.5 }}
                >
                  <GlassCard variant="medium" className="p-5 md:p-6">
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 rounded-lg bg-emerald-deep/10 flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-5 h-5 text-emerald-deep" />
                      </div>
                      <div>
                        <h3
                          className="text-lg text-emerald-deep mb-0.5"
                          style={{ fontFamily: "'DM Serif Display', serif" }}
                        >
                          {topic.title}
                        </h3>
                        <p
                          className="text-[#7a5230] font-semibold mb-2 italic"
                          style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1rem" }}
                        >
                          {topic.subtitle}
                        </p>
                        <p className="text-foreground/75 leading-relaxed">
                          {topic.description}
                        </p>
                      </div>
                    </div>
                  </GlassCard>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Formats */}
      <section className="py-16 md:py-24">
        <div className="container max-w-4xl">
          <div className="text-center mb-12">
            <GlassCard variant="light" className="inline-block px-8 py-4">
              <h2
                className="text-3xl md:text-4xl text-emerald-deep"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Available Formats
              </h2>
            </GlassCard>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {formats.map((format, i) => (
              <motion.div
                key={format.title}
                initial={{ opacity: 0, scale: 0.9 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08, duration: 0.4 }}
              >
                <GlassCard variant="heavy" className="p-5 h-full">
                  <h3
                    className="text-emerald-deep font-semibold text-base mb-1"
                    style={{ fontFamily: "'DM Serif Display', serif" }}
                  >
                    {format.title}
                  </h3>
                  <p className="text-[#7a5230] text-sm font-semibold mb-2">{format.duration}</p>
                  <p className="text-foreground/75 text-sm leading-relaxed">{format.description}</p>
                </GlassCard>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* What You Get */}
      <section className="py-16 md:py-24">
        <div className="container max-w-3xl">
          <GlassCard variant="heavy" className="p-6 md:p-10">
            <h2
              className="text-2xl md:text-3xl text-emerald-deep mb-6 text-center"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              What Organizers Get
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                "Custom talk tailored to your audience and event theme",
                "Pre-event call to align on goals and context",
                "Slide deck and supporting materials",
                "Post-event Q&A or workshop option",
                "Social media promotion to my network",
                "Recording rights negotiable per event",
              ].map((item, i) => (
                <div key={i} className="flex items-start gap-3">
                  <div className="w-5 h-5 rounded-full bg-emerald-deep/10 flex items-center justify-center shrink-0 mt-0.5">
                    <div className="w-2 h-2 rounded-full bg-emerald-deep" />
                  </div>
                  <p className="text-foreground/80 leading-relaxed">{item}</p>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 md:py-28 pb-32">
        <div className="container max-w-2xl">
          <GlassCard variant="dark" className="p-8 md:p-12 text-center">
            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
            >
              <motion.h2
                variants={fadeUp}
                custom={0}
                className="text-3xl md:text-4xl text-cream mb-6"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Bring Regeneration
                <br />
                to Your Stage
              </motion.h2>
              <motion.p
                variants={fadeUp}
                custom={1}
                className="text-cream/85 mb-8 leading-relaxed max-w-lg mx-auto text-lg"
              >
                A conference keynote, a community workshop, a podcast conversation:
                I'd love to share what a decade of building regenerative systems
                has taught me, tuned to your audience.
              </motion.p>
              <motion.div variants={fadeUp} custom={2}>
                <Button
                  asChild
                  size="lg"
                  className="bg-[#f8f2e3] hover:bg-[#f8f2e3]/90 text-[#2f5236] font-semibold px-10 h-12 text-base"
                >
                  <Link href="/contact?path=stage">
                    Book Me to Speak
                    <ArrowRight className="w-4 h-4 ml-2" aria-hidden="true" />
                  </Link>
                </Button>
              </motion.div>
            </motion.div>
          </GlassCard>
        </div>
      </section>

      <div className="h-20" />
    </ParallaxPage>
  );
}
