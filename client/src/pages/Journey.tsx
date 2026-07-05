/*
 * Journey page: Multi-section parallax bg (regen village > soil hyphae).
 * Glassmorphic timeline cards. Official org icons. SEEDS concept art gallery.
 * YouTube embeds. Written in Rye's voice. No em-dashes.
 */

import { useState } from "react";
import { motion } from "framer-motion";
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
const BG_IMAGE = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/dTMcristwoqWhtRL.jpg";

/* Official org icons */
const HEART_LOGO = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/QMRFftMcDTGauKFC.jpg";
const SEEDS_ICON = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/pfLHdeoqhwFlZTQS.png";
const HYPHA_ICON = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/QaCSHGUgdkQrNwdk.jpg";
const REGENCIVICS_ICON = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/kUfzmyzTMplHLABt.png";

/* SEEDS concept art */
const SEEDS_ART = [
  { src: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/RDkAhLQDZBrUQpuk.jpg", alt: "SEEDS Forest Logo" },
  { src: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/VehvzGPGLJKWyUxX.jpg", alt: "SEEDS Village Concept" },
  { src: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/LaGaarzvjhAPrdwr.jpg", alt: "SEEDS Landscape Vision" },
  { src: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/prwSTqZyuBaIUqyc.jpg", alt: "SEEDS Emerald Baya" },
  { src: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/bQqjjojzxCSPyKos.jpg", alt: "SEEDS Bamboo Architecture" },
];

const SEEDS_PDF = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/LmKhJDCVoUNHVxjz.pdf";
const HYPHA_PDF = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/FRMNNZuSJHCBZlPi.pdf";
const REGEN_PDF = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/RpUNMbKQHYXKnlqe.pdf";

const timeline = [
  {
    period: "2012 - 2014",
    title: "The Awakening",
    icon: Globe,
    logo: null,
    content: [
      "After serving in the United States Marine Corps, I set off on a path of self-discovery that took me across the globe. Living in Guatemala, Bali, and various intentional communities, I immersed myself in permaculture, natural building, and indigenous wisdom traditions.",
      "These experiences planted the seeds for everything that followed. I started to see clearly that human systems could be designed to work with nature rather than against it. That insight changed my entire trajectory.",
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
      "This became the laboratory for my ideas about regenerative community design. We explored how groups of people could organize around shared values of ecological stewardship and mutual care. It laid the philosophical and practical groundwork for the NeighbourGood concept... a blueprint for intentional communities designed to thrive in harmony with nature.",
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
      "SEEDS became my most ambitious project. A complete regenerative economic system designed to reward ecological stewardship and community building.",
      "As co-founder and lead architect, I designed the economic model, governance systems, and community frameworks that attracted thousands of members worldwide. SEEDS proved that it was possible to create a currency that incentivized regeneration over extraction... providing universal basic income, funding for regenerative projects, and economic rewards for those contributing to the health of communities and ecosystems.",
      "The SEEDS movement produced extensive educational content, community tools, and a global network of regenerative practitioners. There's so much more to this story.",
    ],
    link: { label: "Download SEEDS Guide", url: SEEDS_PDF },
    website: "https://joinseeds.earth",
    conceptArt: SEEDS_ART,
  },
  {
    period: "2019 - 2021",
    title: "Hypha DAO: Going Long on Civilization",
    icon: Users,
    logo: HYPHA_ICON,
    content: [
      "While building SEEDS, we realized we needed new organizational structures too. You can't run a regenerative economy with extractive governance. So we built Hypha.",
      "Hypha is a Decentralized Autonomous Organization that operates like a healthy ecosystem... with distributed intelligence, transparent governance, and compensation determined by the community rather than hierarchy.",
      "It demonstrated that organizations could function without traditional management structures, using consent-based decision making and role-based compensation to coordinate hundreds of contributors across dozens of countries.",
    ],
    link: { label: "Download Hypha Handbook", url: HYPHA_PDF },
    website: "https://hypha.earth",
    conceptArt: null,
  },
  {
    period: "2022 - 2025",
    title: "The Fatherhood Sabbatical",
    icon: Heart,
    logo: null,
    content: [
      "Becoming a father changed everything. I stepped away from public work to focus on the most regenerative act of all... raising my children with presence, intention, and love.",
      "This wasn't a departure from the mission. It was a deepening of it. The experience of parenthood brought new wisdom about what regenerative civilization actually means at the most intimate scale. In the daily rhythms of family life. In the patience required to nurture growth. In the understanding that the world we're building must work for families and children first.",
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
      "Now I'm back with renewed purpose and deeper clarity. ReGen Civics represents the synthesis of everything I've learned.",
      "ReGen Civics collaborates closely with Hypha and SEEDS, using their tools and infrastructure to build regenerative civic systems. I'm not getting back involved with those organizations directly. Instead, I'm picking up where I left off by leveraging the platforms, protocols, and communities we built together to serve a new mission.",
      "Combining regenerative economics (SEEDS), decentralized governance (Hypha), community design (NeighbourGood), and the grounded wisdom of fatherhood into a comprehensive framework for regenerative civic infrastructure. The focus is on village economy design and consulting... helping communities worldwide transition from extractive to regenerative systems.",
    ],
    link: { label: "Download ReGen Civics Overview", url: REGEN_PDF },
    website: "https://www.regencivics.com",
    conceptArt: null,
  },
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

  return (
    <ParallaxPage bgImage={BG_IMAGE} speed={0.3} overlay="rgba(255,255,255,0.08)" bottomColor="#3d2a1a">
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
              A Decade of Building for Life
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6 }}
              className="text-foreground/85 leading-relaxed max-w-2xl mx-auto text-base md:text-lg"
            >
              From Marine to regenerative systems designer. From founding a small
              holistic cooperative to designing economic systems used by thousands
              of people around the world. Here's how the work has unfolded.
            </motion.p>
          </GlassCard>
        </div>
      </section>

      {/* Timeline */}
      <section className="pb-20">
        <div className="container max-w-4xl">
          <div className="relative">
            {/* Vertical timeline line with draw animation */}
            <motion.div
              className="absolute left-4 md:left-8 top-0 bottom-0 w-0.5 bg-gold-warm/30 origin-top"
              initial={{ scaleY: 0 }}
              whileInView={{ scaleY: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 2, ease: "easeOut" }}
            />

            <div className="space-y-8 md:space-y-12">
              {timeline.map((item, idx) => (
                <motion.div
                  key={item.title}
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
              Interested in Working Together?
            </h2>
            <p className="text-foreground/85 mb-8 max-w-lg mx-auto text-lg">
              Whether it's regenerative village economy design, health coaching,
              or just a conversation about building a better world... let's connect.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href="/contact">
                <Button size="lg" className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream font-semibold px-8 h-12 text-base w-full sm:w-auto">
                  Start a Conversation
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </Link>
              <Link href="/work-with-me">
                <Button size="lg" variant="outline" className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream px-8 h-12 text-base w-full sm:w-auto">
                  View Services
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
