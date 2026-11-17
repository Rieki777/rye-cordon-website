/*
 * Home, v2: the night world. A living weave hero, then the case for games,
 * the games in play, a playable demo of woven knowledge, Amora (hiring),
 * the ReGen Ship, Rye's quest log, reading, and an invitation.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useState } from "react";
import { Link } from "wouter";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowDown, BookOpen } from "lucide-react";
import WeaveCanvas from "@/components/games/WeaveCanvas";
import KnowledgeWeave from "@/components/games/KnowledgeWeave";
import {
  AmoraFeature,
  Eyebrow,
  FinalCTA,
  GamesGrid,
  Marquee,
  PlaySection,
  Reveal,
  ShipFeature,
  Thesis,
} from "@/components/games/GameSections";

const PROFILE = "/images/rye-profile.webp";

function Hero() {
  const reduce = useReducedMotion();
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(hover: none)").matches), []);

  const rise = (d: number, fade = true) =>
    reduce
      ? {}
      : {
          initial: { opacity: fade ? 0 : 1, y: 26 },
          animate: { opacity: 1, y: 0 },
          transition: { delay: d, duration: 0.9, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <section className="relative min-h-[100svh] flex flex-col overflow-hidden">
      <div className="absolute inset-0">
        <WeaveCanvas />
      </div>
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(60%_50%_at_50%_40%,rgba(6,17,14,0.55),transparent_75%)]" />

      <div className="relative z-10 flex-1 container flex flex-col justify-center pt-24 pb-12 md:pt-28 pointer-events-none">
        <motion.div {...rise(0.1)} className="flex flex-wrap gap-2 mb-6 md:mb-8">
          <span className="mpe-chip mpe-mono" style={{ color: "var(--teal)" }}>
            <span className="mpe-dot mpe-breathe" />4 games in play
          </span>
          <a href="#amora" className="mpe-chip mpe-mono pointer-events-auto hover:border-[color:var(--coral)]" style={{ color: "var(--coral)" }}>
            <span className="mpe-dot mpe-breathe" />
            Hiring at Amora
          </a>
          <a href="#ship" className="mpe-chip mpe-mono pointer-events-auto hover:border-[color:var(--sea)]" style={{ color: "var(--sea)" }}>
            <span className="mpe-dot" />
            The ship is sailing
          </a>
        </motion.div>

        <motion.p {...rise(0.2)} className="mpe-mono text-[0.72rem] mpe-gold mb-6">
          Rye (Rieki) Cordon · Game designer for real life
        </motion.p>

        <motion.h1 {...rise(0.05, false)} className="mpe-display [overflow-wrap:anywhere] text-[2.9rem] leading-[0.98] sm:text-7xl md:text-8xl lg:text-[6.5rem] 2xl:text-[7.5rem] max-w-5xl">
          Earth is a <span className="mpe-gold-text">multiplayer</span> game.
        </motion.h1>

        <motion.p {...rise(0.1, false)} className="mpe-serif-italic text-2xl sm:text-3xl md:text-4xl mt-6 max-w-3xl text-[color:var(--ink)]">
          Let's design one worth playing, built on love, truth and freedom.
        </motion.p>

        <motion.p {...rise(0.15, false)} className="mpe-soft text-lg md:text-xl leading-relaxed mt-6 max-w-2xl">
          I build infinite games and serious games: economic, governance and financial games that real people play to
          grow real villages. Each one is woven on a living knowledge base, so the game keeps playing whoever comes and
          goes.
        </motion.p>

        <motion.div {...rise(0.75)} className="flex flex-col sm:flex-row gap-3 mt-8 pointer-events-auto">
          <a href="#play" className="mpe-btn mpe-btn-gold">
            Play the 60 second demo
            <ArrowDown className="w-4 h-4" />
          </a>
          <Link href="/games" className="mpe-btn mpe-btn-ghost">
            See all the games
          </Link>
        </motion.div>
      </div>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.6, duration: 1 }}
        className="relative z-10 container pb-8 mpe-mono text-[0.7rem] mpe-faint pointer-events-none"
      >
        {touch ? "Touch the sky." : "Move your cursor."} You just joined the weave.
      </motion.p>
    </section>
  );
}

function WhoIsPlaying() {
  const [imgOk, setImgOk] = useState(true);
  const stats = [
    { k: "10,000+", v: "SEEDS citizens around the world" },
    { k: "$20M+", v: "moved toward regeneration" },
    { k: "4", v: "organizations founded" },
  ];
  return (
    <section className="mpe-section pb-0 md:pb-0">
      <div className="container">
        <div className="grid md:grid-cols-[auto_1fr] gap-10 md:gap-16 items-center">
          <Reveal>
            <div className="relative w-56 h-56 md:w-72 md:h-72 mx-auto md:mx-0">
              <div className="absolute -inset-3 rounded-[2rem] border border-[color:var(--gold)]/30 rotate-3" />
              {imgOk ? (
                <img
                  src={PROFILE}
                  alt="Rye Cordon"
                  onError={() => setImgOk(false)}
                  loading="lazy"
                  width={288}
                  height={288}
                  className="relative w-full h-full object-cover rounded-[1.75rem] shadow-2xl"
                />
              ) : (
                <div className="relative w-full h-full rounded-[1.75rem] grid place-items-center bg-[color:var(--night-3)] mpe-display text-7xl mpe-gold">R</div>
              )}
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <Eyebrow>Who's playing</Eyebrow>
            <h2 className="mpe-display text-4xl md:text-5xl mb-6">Hi, I'm Rye.</h2>
            <div className="space-y-4 text-lg mpe-soft leading-relaxed max-w-2xl">
              <p>
                I'm a game designer for real life. For over a decade I've been chasing one question:{" "}
                <em className="text-white">what would our systems look like if playing them healed us and our Earth?</em>
              </p>
              <p>
                I co-created SEEDS, helped build Hypha, took four years to raise my children, and came back to build
                ReGen Civics, Village OS, the Amora Game and the ReGen Ship. Right now most of my days go to Amora.
              </p>
            </div>
            <dl className="flex flex-wrap gap-x-10 gap-y-5 mt-8">
              {stats.map((s) => (
                <div key={s.v}>
                  <dt className="mpe-display text-3xl mpe-gold">{s.k}</dt>
                  <dd className="mpe-faint text-sm">{s.v}</dd>
                </div>
              ))}
            </dl>
            <Link href="/journey" className="mpe-link mt-8">
              Read my full story <ArrowRight className="w-4 h-4" />
            </Link>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

type Teaser = { slug: string; title: string; excerpt: string; category: string };

function Reading() {
  const [posts, setPosts] = useState<Teaser[]>([]);
  useEffect(() => {
    let live = true;
    import("@/data/blogPosts").then((m) => {
      if (live) setPosts(m.blogPosts.slice(0, 3));
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <section className="mpe-section">
      <div className="container grid lg:grid-cols-[1fr_1.3fr] gap-8 lg:gap-10">
        <Reveal className="h-full">
          <Link href="/book" className="group block relative h-full min-h-[420px] rounded-[1.5rem] overflow-hidden border border-[color:var(--line)]">
            <img
              src="/images/book/cover-long-table-sm.webp"
              alt="Illustration of a village gathered around a long table"
              loading="lazy"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-[1.2s] group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#06110e] via-[#06110e]/40 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-7 md:p-9">
              <p className="mpe-mono text-[0.65rem] mpe-gold mb-3">The free book</p>
              <h3 className="mpe-display text-3xl md:text-4xl mb-3">A Day in the Life of a ReGen NeighborGood</h3>
              <p className="mpe-soft mb-5 max-w-md">One day inside a neighborhood designed for life. The clearest picture I can paint of the world these games build.</p>
              <span className="mpe-btn mpe-btn-gold">
                <BookOpen className="w-4 h-4" />
                Read it free
              </span>
            </div>
          </Link>
        </Reveal>
        <div>
          <Reveal>
            <div className="flex items-end justify-between gap-4 mb-6">
              <div>
                <Eyebrow>Field notes</Eyebrow>
                <h2 className="mpe-display text-4xl md:text-5xl">Recent writing</h2>
              </div>
              <Link href="/blog" className="mpe-link shrink-0 mb-1">
                All writing <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </Reveal>
          <div className="divide-y divide-[color:var(--line)] border-y border-[color:var(--line)]">
            {posts.map((p, i) => (
              <Reveal key={p.slug} delay={i * 0.06}>
                <Link href={`/blog/${p.slug}`} className="group flex gap-6 py-6 items-start">
                  <span className="mpe-mono text-xs mpe-faint pt-1.5">0{i + 1}</span>
                  <div className="flex-1">
                    <p className="mpe-mono text-[0.7rem] mpe-gold mb-2">{p.category.replace(/-/g, " ")}</p>
                    <h3 className="mpe-display text-xl md:text-2xl leading-snug group-hover:text-[color:var(--gold)] transition-colors">{p.title}</h3>
                    <p className="mpe-soft text-[0.95rem] mt-2 line-clamp-2">{p.excerpt}</p>
                  </div>
                  <ArrowRight className="w-5 h-5 mt-2 mpe-faint group-hover:text-[color:var(--gold)] group-hover:translate-x-1 transition-all shrink-0" />
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  useEffect(() => {
    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Person",
          "@id": "https://multiplayer.earth/#rye-cordon",
          name: "Rye (Rieki) Cordon",
          alternateName: "Rieki Cordon",
          jobTitle: "Game designer for regenerative villages",
          description:
            "Designs infinite games and serious games: economic, governance and financial games for regenerative villages, woven on living knowledge bases.",
          image: `https://multiplayer.earth${PROFILE}`,
          knowsAbout: [
            "Infinite games",
            "Serious games",
            "Regenerative economics",
            "Decentralized governance",
            "Village economy design",
            "Knowledge bases",
            "Community design",
          ],
          sameAs: ["https://www.linkedin.com/in/rieki-cordon777/", "https://regencivics.earth", "https://www.youtube.com/@SEEDSRegenerativeEconomies"],
          worksFor: [
            { "@type": "Organization", name: "Amora", url: "https://amora.cr" },
            { "@type": "Organization", name: "ReGen Civics", url: "https://regencivics.earth" },
          ],
          founder: [
            { "@type": "Organization", name: "The Heart Collaborative" },
            { "@type": "Organization", name: "SEEDS", url: "https://joinseeds.earth" },
            { "@type": "Organization", name: "Hypha", url: "https://hypha.earth" },
            { "@type": "Organization", name: "ReGen Civics", url: "https://regencivics.earth" },
          ],
        },
        {
          "@type": "WebSite",
          name: "multiplayer.earth",
          url: "https://multiplayer.earth",
          description: "Earth is a multiplayer game. Rye Cordon designs infinite games for civilizations built on love, truth and freedom.",
          author: { "@id": "https://multiplayer.earth/#rye-cordon" },
        },
      ],
    };
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonLd);
    script.id = "home-jsonld";
    document.head.appendChild(script);
    return () => document.getElementById("home-jsonld")?.remove();
  }, []);

  return (
    <div className="mpe mpe-grain">
      <Hero />
      <Marquee />
      <AmoraFeature />
      <ShipFeature />
      <PlaySection>
        <KnowledgeWeave />
      </PlaySection>
      <Thesis />
      <GamesGrid
        only={["regencivics", "village-os"]}
        eyebrow="Also in play"
        title="The board and the engine"
        blurb="Every village I work with plays on these two. One is the civic game board, the other is the open source software underneath."
      />
      <WhoIsPlaying />
      <Reading />
      <FinalCTA />
    </div>
  );
}
