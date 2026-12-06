/*
 * The bookshelf. Every edition of the day-in-the-life series: what you can
 * read now, and what is held back. Reading is free. The email gate lives on
 * the PDF downloads only.
 */

import { useState } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import {
  BookOpen,
  BookMarked,
  Download,
  Mail,
  Sparkles,
  CheckCircle,
  Lock,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";
import NeighborGoodMap from "@/components/NeighborGoodMap";
import { editions, readingMinutes } from "@/data/books";
import { trpc } from "@/lib/trpc";
import { bookSrcSet } from "@/lib/bookImage";

const ASSETS = "/storage/multiplayer/legacy";
const BG = "/images/bg/book.webp";
const VILLAGE = `${ASSETS}/pCByqDVmfpRgbzjE.png`;
const BOOK_CHILDRENS = `${ASSETS}/QFfHxSeZHaGRfLsE.pdf`;
const BOOK_FULL = `${ASSETS}/SYbsbMzlBalxPPVw.pdf`;

function DownloadGate() {
  const [email, setEmail] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const subscribe = trpc.newsletter.subscribe.useMutation({
    onSuccess: () => setUnlocked(true),
  });

  if (unlocked) {
    return (
      <div>
        <div className="flex items-center justify-center gap-2 text-emerald-deep mb-5">
          <CheckCircle className="w-5 h-5 text-gold-warm" />
          <p className="font-medium">
            You are on the list. The PDFs are right here to keep.
          </p>
        </div>
        <div className="space-y-4">
          <a href={BOOK_CHILDRENS} target="_blank" rel="noopener noreferrer" className="block group">
            <div className="border-2 border-sage-light/60 rounded-xl p-5 hover:border-gold-warm hover:bg-gold-warm/5 transition-all">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-gold-warm/15 flex items-center justify-center shrink-0">
                  <Sparkles className="w-6 h-6 text-gold-warm" />
                </div>
                <div>
                  <h4 className="text-lg font-semibold text-emerald-deep group-hover:text-gold-warm transition-colors">
                    Illustrated edition
                  </h4>
                  <p className="text-gold-warm text-xs font-medium mt-2 flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" /> 44 pages, illustrated PDF
                  </p>
                </div>
              </div>
            </div>
          </a>
          <a href={BOOK_FULL} target="_blank" rel="noopener noreferrer" className="block group">
            <div className="border-2 border-sage-light/60 rounded-xl p-5 hover:border-emerald-deep hover:bg-emerald-deep/5 transition-all">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-emerald-deep/15 flex items-center justify-center shrink-0">
                  <BookMarked className="w-6 h-6 text-emerald-deep" />
                </div>
                <div>
                  <h4 className="text-lg font-semibold text-emerald-deep group-hover:text-gold-warm transition-colors">
                    Complete edition
                  </h4>
                  <p className="text-emerald-deep text-xs font-medium mt-2 flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" /> 46 pages, full text + illustrations PDF
                  </p>
                </div>
              </div>
            </div>
          </a>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (email.trim()) subscribe.mutate({ email: email.trim() });
      }}
      className="max-w-md mx-auto"
    >
      <h3
        className="text-2xl text-emerald-deep mb-2 text-center"
        style={{ fontFamily: "'DM Serif Display', serif" }}
      >
        Want the PDFs to keep?
      </h3>
      <p className="text-foreground/70 text-center mb-5">
        The whole book is free to read right here, no email needed. If you want
        the PDFs to keep or print, drop your address and they are yours, and you join
        my infrequent letters.
      </p>
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
            aria-label="Email address"
            className="w-full pl-9 pr-3 py-3 bg-white/80 border border-emerald-deep/20 rounded-lg text-foreground placeholder:text-foreground/40 focus:outline-none focus:border-gold-warm focus:ring-1 focus:ring-gold-warm/40 transition-all"
          />
        </div>
        <Button
          type="submit"
          disabled={subscribe.isPending}
          className="bg-[#7a5230] hover:bg-[#62421f] text-cream font-semibold px-6 h-auto"
        >
          {subscribe.isPending ? "Sending" : "Send the PDFs"}
        </Button>
      </div>
      {subscribe.isError && (
        <p className="text-red-700 text-sm mt-2 text-center">
          That did not go through on my side. The whole book is still free to read right here.
        </p>
      )}
    </form>
  );
}

export default function Book() {
  return (
    <ParallaxPage bgImage={BG} speed={0.3} overlay="rgba(0,0,0,0.1)" bottomColor="#2a1a0e">
      {/* Hero */}
      <section className="pt-28 pb-12 md:pt-36 md:pb-16">
        <div className="container max-w-3xl text-center">
          <GlassCard variant="heavy" className="p-8 md:p-12">
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-gold-warm text-sm uppercase tracking-[0.25em] mb-3"
            >
              The Books
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="text-3xl md:text-5xl text-emerald-deep mb-4"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              A Day in the Life
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="text-foreground/80 max-w-xl mx-auto leading-relaxed"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.3rem" }}
            >
              A growing series of days inside a world that works. Each one enters
              through a different door. All of them free to read right here.
            </motion.p>
          </GlassCard>
        </div>
      </section>

      {/* The shelf */}
      <section className="pb-12">
        <div className="container max-w-5xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {editions.map((edition, i) => {
              const readable = edition.status === "published";
              const card = (
                <GlassCard
                  variant="heavy"
                  className={`h-full overflow-hidden flex flex-col transition-all duration-300 ${
                    readable ? "hover:shadow-2xl hover:-translate-y-1" : ""
                  }`}
                >
                  <div className="relative">
                    <img
                      src={edition.cover}
                      srcSet={bookSrcSet(edition.cover)}
                      sizes="(max-width: 767px) 92vw, 420px"
                      alt={edition.title}
                      className={`w-full h-48 md:h-56 object-cover ${
                        readable ? "" : "grayscale-[35%] opacity-80"
                      }`}
                      loading="lazy"
                    />
                    <div className="absolute top-3 left-3">
                      <span className="bg-emerald-deep/90 text-cream text-xs font-semibold px-3 py-1 rounded-full uppercase tracking-wider">
                        {edition.volume}
                      </span>
                    </div>
                    {!readable && (
                      <div className="absolute top-3 right-3">
                        <span className="bg-[#7a5230] text-cream text-xs font-semibold px-3 py-1 rounded-full uppercase tracking-wider flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          Held back
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-6 flex flex-col flex-1">
                    <h2
                      className="text-xl md:text-2xl text-emerald-deep mb-1"
                      style={{ fontFamily: "'DM Serif Display', serif" }}
                    >
                      {edition.title}
                    </h2>
                    <p
                      className="text-earth mb-3"
                      style={{
                        fontFamily: "'Cormorant Garamond', serif",
                        fontStyle: "italic",
                      }}
                    >
                      {edition.subtitle}
                    </p>
                    <p className="text-foreground/75 leading-relaxed flex-1">
                      {edition.description}
                    </p>

                    {readable ? (
                      <div className="mt-5 flex items-center justify-between gap-3">
                        <span className="text-foreground/75 text-sm">
                          {edition.spreads.length} chapters · {readingMinutes(edition)} min
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-emerald-deep font-semibold group-hover:text-gold-warm">
                          Read it
                          <ArrowRight className="w-4 h-4" />
                        </span>
                      </div>
                    ) : (
                      <div className="mt-5 bg-gold-warm/10 border border-gold-warm/30 rounded-xl p-4">
                        <p className="text-foreground/80 text-sm leading-relaxed">
                          {edition.withheldNote}
                        </p>
                      </div>
                    )}
                  </div>
                </GlassCard>
              );

              return (
                <motion.div
                  key={edition.slug}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ delay: i * 0.08, duration: 0.5 }}
                  className="group"
                >
                  {readable ? (
                    <Link href={`/book/${edition.slug}`} className="block h-full">
                      {card}
                    </Link>
                  ) : (
                    card
                  )}
                </motion.div>
              );
            })}
          </div>

          <p className="text-center mt-8 text-sm"><span className="inline-block px-4 py-1.5 rounded-full bg-[#24261d]/75 text-cream">
            More days are being written. Want to write one?{" "}
            <Link href="/contact" className="underline underline-offset-2 hover:text-gold-warm">Write to me</Link>.
          </span></p>
        </div>
      </section>

      {/* Explorable village */}
      <section className="py-12">
        <div className="container max-w-4xl">
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7 }}
          >
            <NeighborGoodMap
              src={VILLAGE}
              alt="Illustration of a ReGen NeighborGood: treehouses, food forest, waterfall, and rewilding animals"
            />
          </motion.div>
        </div>
      </section>

      {/* PDF gate */}
      <section className="py-12 pb-32">
        <div className="container max-w-3xl">
          <GlassCard variant="heavy" className="p-8 md:p-12">
            <DownloadGate />
          </GlassCard>
        </div>
      </section>
    </ParallaxPage>
  );
}
