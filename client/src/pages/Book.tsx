/*
 * The Book page: A Day in the Life of a ReGen NeighborGood.
 * v1: editions + soft email gate on downloads. The full web reader
 * (day-arc palette, spread-by-spread) arrives with the book rebuild.
 */

import { useState } from "react";
import { motion } from "framer-motion";
import { BookOpen, BookMarked, Download, Mail, Sparkles, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";
import { trpc } from "@/lib/trpc";

const ASSETS = "/storage/multiplayer/legacy";
const BG = `${ASSETS}/pOzOblpFJJtcclZl.jpg`;
const VILLAGE = `${ASSETS}/pCByqDVmfpRgbzjE.png`;
const BOOK_CHILDRENS = `${ASSETS}/QFfHxSeZHaGRfLsE.pdf`;
const BOOK_FULL = `${ASSETS}/SYbsbMzlBalxPPVw.pdf`;

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.1, duration: 0.5, ease: "easeOut" as const },
  }),
};

function EmailGate({ onUnlocked }: { onUnlocked: () => void }) {
  const [email, setEmail] = useState("");
  const subscribe = trpc.newsletter.subscribe.useMutation({
    onSuccess: onUnlocked,
  });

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
        Where should I send it?
      </h3>
      <p className="text-foreground/70 text-center mb-5">
        Drop your email and the PDF is yours. I'll also send occasional Field
        Notes; leave anytime with one click.
      </p>
      <div className="flex gap-2">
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
          className="bg-gold-warm hover:bg-gold-warm/90 text-cream font-semibold px-6 h-auto"
        >
          {subscribe.isPending ? "Sending" : "Send Me the Book"}
        </Button>
      </div>
      {subscribe.isError && (
        <p className="text-red-700 text-sm mt-2 text-center">
          That didn't go through. Check the email and try again.
        </p>
      )}
    </form>
  );
}

export default function Book() {
  const [unlocked, setUnlocked] = useState(false);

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
              The Book
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="text-3xl md:text-5xl text-emerald-deep mb-4"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              A Day in the Life of a ReGen NeighborGood
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="text-foreground/80 max-w-xl mx-auto leading-relaxed"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.3rem" }}
            >
              One day, sunrise to embers, inside a neighborhood designed for
              life. Free to read, download, and share.
            </motion.p>
          </GlassCard>
        </div>
      </section>

      {/* Village art */}
      <section className="pb-12">
        <div className="container max-w-4xl">
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7 }}
            className="rounded-2xl overflow-hidden shadow-2xl"
          >
            <img
              src={VILLAGE}
              alt="Watercolor illustration of a ReGen NeighborGood village"
              className="w-full h-auto"
              loading="lazy"
            />
          </motion.div>
        </div>
      </section>

      {/* Gate + editions */}
      <section className="py-12 md:py-16 pb-32">
        <div className="container max-w-3xl">
          <GlassCard variant="heavy" className="p-8 md:p-12">
            {!unlocked ? (
              <EmailGate onUnlocked={() => setUnlocked(true)} />
            ) : (
              <div>
                <div className="flex items-center justify-center gap-2 text-emerald-deep mb-6">
                  <CheckCircle className="w-5 h-5 text-gold-warm" />
                  <p className="font-medium">
                    Sent. Check your inbox, and welcome to the NeighborGood.
                    Your downloads are ready below.
                  </p>
                </div>
                <div className="space-y-4">
                  <a href={BOOK_CHILDRENS} target="_blank" rel="noopener noreferrer" className="block group">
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
                            Watercolor art on every page, made for reading aloud
                            and sharing the vision with all ages.
                          </p>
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
                        <div className="flex-1">
                          <h4 className="text-lg font-semibold text-emerald-deep group-hover:text-gold-warm transition-colors">
                            Complete Edition
                          </h4>
                          <p className="text-foreground/60 text-sm mt-1">
                            The full manuscript with all the detail, philosophy,
                            and world-building, in alternating art and text spreads.
                          </p>
                          <p className="text-emerald-deep text-xs font-medium mt-2 flex items-center gap-1">
                            <Download className="w-3.5 h-3.5" /> 46 pages, full text + illustrations PDF
                          </p>
                        </div>
                      </div>
                    </div>
                  </a>
                </div>
              </div>
            )}
          </GlassCard>

          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            variants={fadeUp}
            custom={1}
            className="text-center mt-8"
          >
            <p className="text-cream/90 text-sm" style={{ textShadow: "0 1px 6px rgba(0,0,0,0.5)" }}>
              <BookOpen className="w-4 h-4 inline mr-1.5 -mt-0.5" />
              A full web reading experience of the book is on its way to this page.
            </p>
          </motion.div>
        </div>
      </section>
    </ParallaxPage>
  );
}
