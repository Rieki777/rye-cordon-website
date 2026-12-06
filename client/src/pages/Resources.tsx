/*
 * Resources page: Parallax bg. Glassmorphic cards. Featured book + NeighbourGood.
 * SEEDS/Hypha/RegenCivics logos with website buttons. Authorship clarification.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Download, BookOpen, Heart, Leaf, Sprout, Users, Star, X, Sparkles, BookMarked, ExternalLink, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.1, duration: 0.5, ease: "easeOut" as const },
  }),
};

const BG = "/images/bg/resources.webp";
const VILLAGE_IMG = "/storage/multiplayer/legacy/pCByqDVmfpRgbzjE.png";
const SEEDS_ICON = "/storage/multiplayer/legacy/pfLHdeoqhwFlZTQS.png";
const HYPHA_ICON = "/storage/multiplayer/legacy/QaCSHGUgdkQrNwdk.jpg";
const REGENCIVICS_ICON = "/storage/multiplayer/legacy/kUfzmyzTMplHLABt.png";

const BOOK_CHILDRENS = "/storage/multiplayer/legacy/QFfHxSeZHaGRfLsE.pdf";
const BOOK_FULL = "/storage/multiplayer/legacy/SYbsbMzlBalxPPVw.pdf";
const LIFEHACK_PDF = "/storage/multiplayer/legacy/tJDipmbuNVGCXHdm.pdf";
const TERRAIN_PDF = "/storage/multiplayer/legacy/KGuZbIegxKFTRAhi.pdf";
const HEART_PDF = "/storage/multiplayer/legacy/ahfdIElWoYHzPtyh.pdf";

interface ResourceItem {
  title: string;
  subtitle: string;
  description: string;
  icon: typeof BookOpen;
  url: string;
  urlLabel?: string;
  featured?: boolean;
  image?: string;
  logo?: string;
  websiteUrl?: string;
  websiteLabel?: string;
  isExternal?: boolean;
}

interface ResourceGroup {
  category: string;
  items: ResourceItem[];
}

const resources: ResourceGroup[] = [
  {
    category: "Featured",
    items: [
      {
        title: "A Day in the Life of a ReGen NeighborGood",
        subtitle: "Free Illustrated Book",
        description:
          "Spend one day inside a neighborhood designed for life. Sunrise garden walks, a school that looks like a forest, a market that runs on gratitude, a fire ceremony under the stars. Original artwork for every chapter.",
        icon: BookOpen,
        url: "#book-modal",
        featured: true,
        image: VILLAGE_IMG,
      },
      {
        title: "Our NeighbourGood: A Blueprint",
        subtitle: "The Original Vision Document",
        description:
          "This is where it all started. My original blueprint for co-creating societies designed for the 21st century and beyond, first published in 2017. A detailed vision for regenerative village organizing that became the foundation for everything I've built since.",
        icon: Star,
        url: "/storage/multiplayer/legacy/RkIIOGRbRQxLbRuC.pdf",
        featured: true,
      },
    ],
  },
  {
    category: "Health & Wellness",
    items: [
      {
        title: "Operation Life Hack",
        subtitle: "Health Coaching Guide",
        description:
          "A full guide for reclaiming your health through the terrain model, fasting, whole foods, and natural hygiene. I use this with my coaching clients who are ready to take ownership of their health.",
        icon: Heart,
        url: LIFEHACK_PDF,
      },
      {
        title: "Getting Started with the Terrain Model Diet",
        subtitle: "Natural Hygiene Guide",
        description:
          "A practical introduction to the terrain model of health and natural hygiene. Understanding how to create the conditions for your body to heal itself through diet, rest, and lifestyle.",
        icon: Leaf,
        url: TERRAIN_PDF,
      },
    ],
  },
  {
    category: "Philosophy & Framework",
    items: [
      {
        title: "Lead with Heart, Manage with Mind, Know with Gut",
        subtitle: "Personal Framework",
        description:
          "The HEART framework that underlies all of my work. Holism, Ecocentrism, Altruism, Regenerative, Transformative. A guide for navigating complexity through the wisdom of heart, mind, and gut.",
        icon: Heart,
        url: HEART_PDF,
      },
    ],
  },
  {
    category: "Regenerative Economics & Governance",
    items: [
      {
        title: "SEEDS Guide V0.8.5",
        subtitle: "Community Edition",
        description:
          "The full guide to the SEEDS regenerative economic system. I crafted this document in conjunction with hundreds of community members giving feedback. It covers the economic model, governance, community tools, and the vision for a regenerative financial system. This is the document that explains how we designed money to flow toward regeneration.",
        icon: Sprout,
        url: "https://explore.joinseeds.earth/1.-seeds-foundations-start-here/2.-the-seeds-guide/",
        urlLabel: "Read the SEEDS Guide",
        isExternal: true,
        logo: SEEDS_ICON,
        websiteUrl: "https://joinseeds.earth",
        websiteLabel: "joinseeds.earth",
      },
      {
        title: "SEEDS Constitution",
        subtitle: "Foundational Governance Document",
        description:
          "The constitutional framework for the SEEDS ecosystem. I led the drafting of this document with input and feedback from hundreds of SEEDS citizens. It establishes the principles, rights, and governance structures for a regenerative economic system.",
        icon: Sprout,
        url: "https://explore.joinseeds.earth/1.-seeds-foundations-start-here/",
        urlLabel: "Read the SEEDS Constitution",
        isExternal: true,
        logo: SEEDS_ICON,
        websiteUrl: "https://joinseeds.earth",
        websiteLabel: "joinseeds.earth",
      },
      {
        title: "Hypha Handbook V0.3",
        subtitle: "DAO Operations Guide",
        description:
          "The operational handbook for Hypha DAO. I crafted this document with extensive community input. It covers decentralized governance, role-based compensation, proposal systems, and how to coordinate without hierarchy. A practical guide for anyone building regenerative organizations.",
        icon: Users,
        url: "https://docs.google.com/document/d/1hFJPe1N0yyntJ9g-iQFvhtf9j2pDsxmmG-ufxqnAt5g/edit?usp=sharing",
        urlLabel: "Read the Hypha Handbook",
        isExternal: true,
        logo: HYPHA_ICON,
        websiteUrl: "https://hypha.earth",
        websiteLabel: "hypha.earth",
      },
      {
        title: "ReGen Civics",
        subtitle: "Civic game board",
        description:
          "Where land projects design their village economies and play them for real. Seasons, quests and a shared game board that helps land projects find their people, their money and their governance. This is the current focus of my work.",
        icon: Globe,
        url: "https://regencivics.earth",
        urlLabel: "Visit ReGen Civics",
        isExternal: true,
        logo: REGENCIVICS_ICON,
        websiteUrl: "https://regencivics.earth",
        websiteLabel: "regencivics.earth",
      },
    ],
  },
];

export default function Resources() {
  const [showBookModal, setShowBookModal] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  // the edition picker is a real dialog: focus goes in, Tab stays in, Escape closes, focus comes back
  useEffect(() => {
    if (!showBookModal) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => panelRef.current?.querySelector<HTMLElement>("button, a[href]")?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setShowBookModal(false);
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>("button, a[href]"));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = panelRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      openerRef.current?.focus({ preventScroll: true });
    };
  }, [showBookModal]);

  return (
    <>
    <ParallaxPage bgImage={BG} speed={0.3} overlay="rgba(255,255,255,0.1)">
      {/* Hero */}
      <section className="pt-28 pb-16 md:pt-36 md:pb-20">
        <div className="container text-center">
          <GlassCard variant="light" className="p-8 md:p-12 max-w-3xl mx-auto">
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-[#8a5a1c] text-sm uppercase tracking-[0.25em] mb-3"
            >
              The Toolkit
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="text-3xl md:text-5xl text-emerald-deep mb-4"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              Game Manuals & Blueprints
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="text-foreground/70 max-w-lg mx-auto leading-relaxed"
              style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: "1.15rem",
              }}
            >
              Guides, frameworks, and handbooks from a decade of designing Games
              for Earth. All free to download and share.
            </motion.p>
          </GlassCard>
        </div>
      </section>

      {/* Resources */}
      <section className="py-12 md:py-16">
        <div className="container max-w-4xl">
          {resources.map((group, gi) => (
            <div key={group.category} className={gi > 0 ? "mt-14" : ""}>
              <motion.div
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                variants={fadeUp}
                custom={0}
              >
                <GlassCard variant="light" className="inline-block px-6 py-2 mb-6">
                  <h2
                    className="text-xl md:text-2xl text-emerald-deep"
                    style={{ fontFamily: "'DM Serif Display', serif" }}
                  >
                    {group.category}
                  </h2>
                </GlassCard>
              </motion.div>

              <div className="space-y-6">
                {group.items.map((item, i) => (
                  <motion.div
                    key={item.title}
                    initial="hidden"
                    whileInView="visible"
                    viewport={{ once: true, margin: "-40px" }}
                    variants={fadeUp}
                    custom={i}
                  >
                    {item.featured ? (
                      /* Featured card */
                      <GlassCard variant="heavy" className="overflow-hidden">
                        {item.image && (
                          <div className="relative h-48 md:h-64 overflow-hidden">
                            <img
                              src={item.image}
                              alt={item.title}
                              className="w-full h-full object-cover hover:scale-105 transition-transform duration-700"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-emerald-deep/60 to-transparent" />
                            <div className="absolute bottom-4 left-6">
                              <span className="bg-[#7a5230] text-cream text-xs font-semibold px-3 py-1 rounded-full uppercase tracking-wider">
                                Free Book
                              </span>
                            </div>
                          </div>
                        )}
                        <div className="p-6 md:p-8">
                          <h3
                            className="text-2xl text-emerald-deep mb-1"
                            style={{ fontFamily: "'DM Serif Display', serif" }}
                          >
                            {item.title}
                          </h3>
                          <p
                            className="text-[#8a5a1c] text-sm mb-3"
                            style={{
                              fontFamily: "'Cormorant Garamond', serif",
                              fontStyle: "italic",
                            }}
                          >
                            {item.subtitle}
                          </p>
                          <p className="text-foreground/70 leading-relaxed mb-6">
                            {item.description}
                          </p>
                          {item.url === "#book-modal" ? (
                            <Button
                              className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream h-11 px-6"
                              onClick={() => setShowBookModal(true)}
                            >
                              <Download className="w-4 h-4 mr-2" />
                              Choose Your Edition
                            </Button>
                          ) : (
                            <Button asChild className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream h-11 px-6">
                              <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                                <Download className="w-4 h-4 mr-2" />
                                Download Free PDF
                              </a>
                            </Button>
                          )}
                        </div>
                      </GlassCard>
                    ) : (
                      /* Regular card */
                      <GlassCard
                        variant="medium"
                        className="p-6 hover:bg-white/85 transition-all hover:shadow-xl hover:-translate-y-1 duration-300"
                      >
                        <div className="flex items-start gap-4">
                          <div className="w-12 h-12 rounded-lg bg-sage-light/80 flex items-center justify-center shrink-0 overflow-hidden">
                            {item.logo ? (
                              <img
                                src={item.logo}
                                alt={item.title}
                                className="w-10 h-10 object-contain"
                              />
                            ) : (
                              <item.icon className="w-5 h-5 text-emerald-deep" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3
                              className="text-lg text-emerald-deep mb-0.5"
                              style={{ fontFamily: "'DM Serif Display', serif" }}
                            >
                              {item.title}
                            </h3>
                            <p
                              className="text-[#8a5a1c] text-sm mb-2"
                              style={{
                                fontFamily: "'Cormorant Garamond', serif",
                                fontStyle: "italic",
                              }}
                            >
                              {item.subtitle}
                            </p>
                            <p className="text-foreground/60 text-sm leading-relaxed mb-4">
                              {item.description}
                            </p>
                            <div className="flex flex-wrap gap-3">
                              <Button asChild
                                  size="sm"
                                  variant="outline"
                                  className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream text-xs"
                                >
                                <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                  {item.isExternal ? (
                                    <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5 mr-1.5" />
                                  )}
                                  {item.urlLabel || "Download PDF"}
                                </a>
                              </Button>
                              {item.websiteUrl && (
                                <Button asChild
                                    size="sm"
                                    variant="outline"
                                    className="border-gold-warm/60 text-[#8a5a1c] hover:bg-gold-warm hover:text-cream text-xs"
                                  >
                                  <a
                                  href={item.websiteUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                    <Globe className="w-3.5 h-3.5 mr-1.5" />
                                    {item.websiteLabel || "Visit Website"}
                                  </a>
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      </GlassCard>
                    )}
                  </motion.div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="h-20" />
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
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="book-modal-title"
            className="relative bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl max-w-lg w-full p-6 md:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close"
              onClick={() => setShowBookModal(false)}
              className="absolute top-3 right-3 p-2 rounded-full text-foreground/60 hover:text-foreground/80 transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="text-center mb-6">
              <BookOpen className="w-10 h-10 text-gold-warm mx-auto mb-3" />
              <h3
                id="book-modal-title"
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
                      <p className="text-[#8a5a1c] text-xs font-medium mt-2 flex items-center gap-1">
                        <Download className="w-3.5 h-3.5" />
                        44 pages, illustrated PDF
                      </p>
                    </div>
                  </div>
                </div>
              </a>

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
