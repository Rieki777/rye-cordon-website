/*
 * Contact / Inquiry form. Multi-step conversational flow.
 * Step 1: What brings you here?
 * Step 2: Tell me about your project or situation
 * Step 3: Your name and email
 * Stores in DB + notifies owner.
 */

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, CheckCircle, AlertCircle, ArrowRight, ArrowLeft, Sprout, Heart, Mic, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import ParallaxPage from "@/components/ParallaxPage";
import GlassCard from "@/components/GlassCard";

const BG_IMAGE = "/storage/multiplayer/legacy/QXqIXqPsTspsvnHw.jpg";

type InquiryType = "village-consulting" | "one-on-one-coaching" | "speaking" | "other";

const inquiryOptions: { value: InquiryType; label: string; minimum: string; icon: typeof Sprout; description: string }[] = [
  {
    value: "speaking",
    label: "Book Rye to speak",
    minimum: "Most common · varies by engagement",
    icon: Mic,
    description: "Keynotes, workshops, podcasts, and educational sessions on regenerative systems.",
  },
  {
    value: "village-consulting",
    label: "Design a village economy",
    minimum: "$20,000+ | 3 month minimum | very limited spots",
    icon: Sprout,
    description: "I steward land or a community. Regenerative village economy design, governance frameworks, and community infrastructure.",
  },
  {
    value: "one-on-one-coaching",
    label: "Reset my health",
    minimum: "$15,000+ | 1 year commitment | very limited spots",
    icon: Heart,
    description: "Private 1-on-1 coaching. A complete life reset across physical, mental, emotional, and spiritual dimensions.",
  },
  {
    value: "other",
    label: "Something else",
    minimum: "",
    icon: HelpCircle,
    description: "Joining Amora or the ship crew, partnerships, media, or a wild idea. Go ahead, I'm listening.",
  },
];

const stepVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 80 : -80,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
    transition: { duration: 0.35, ease: "easeOut" as const },
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -80 : 80,
    opacity: 0,
    transition: { duration: 0.25, ease: "easeIn" as const },
  }),
};

export default function Contact() {
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState(1);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    inquiryType: "" as InquiryType | "",
    website: "",
    budget: "",
    message: "",
    goals: "",
  });
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const submitMutation = trpc.contact.submit.useMutation({
    onSuccess: () => setSubmitted(true),
    onError: (err) => setError(err.message),
  });

  const goNext = () => {
    setDirection(1);
    setStep((s) => Math.min(s + 1, 3));
  };

  const goBack = () => {
    setDirection(-1);
    setStep((s) => Math.max(s - 1, 1));
  };

  const handleSubmit = () => {
    setError("");
    if (!formData.inquiryType) {
      setError("Please select an inquiry type.");
      return;
    }
    if (!formData.name.trim() || !formData.email.trim()) {
      setError("Please fill in your name and email.");
      return;
    }
    if (!formData.message.trim()) {
      setError("Please share a bit about your project or situation.");
      return;
    }

    submitMutation.mutate({
      name: formData.name,
      email: formData.email,
      inquiryType: formData.inquiryType,
      website: formData.website || undefined,
      budget: formData.budget || undefined,
      message: formData.message,
      goals: formData.goals || undefined,
    });
  };

  if (submitted) {
    return (
      <ParallaxPage bgImage={BG_IMAGE} speed={0.3} overlay="rgba(0,0,0,0.4)">
        <section className="min-h-[100svh] flex items-center justify-center px-4 py-32">
          <GlassCard variant="heavy" className="p-8 md:p-12 max-w-lg text-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5 }}
            >
              <CheckCircle className="w-16 h-16 text-emerald-deep mx-auto mb-6" />
              <h2
                className="text-2xl md:text-3xl text-emerald-deep mb-4"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Quest Received
              </h2>
              <p className="text-foreground/85 leading-relaxed mb-6 text-lg">
                I read every inquiry myself and reply within a few business days.
                If we're a fit, the next step is a real conversation, free and
                without obligation.
              </p>
              <a href="/">
                <Button className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream">
                  Back to Home
                </Button>
              </a>
            </motion.div>
          </GlassCard>
        </section>
      </ParallaxPage>
    );
  }

  return (
    <ParallaxPage bgImage={BG_IMAGE} speed={0.3} overlay="rgba(0,0,0,0.4)">
      <section className="min-h-[100svh] py-28 md:py-36 px-4">
        <div className="container max-w-2xl">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-8"
          >
            <p
              className="text-gold-light text-sm uppercase tracking-[0.2em] mb-3"
              style={{ textShadow: "0 2px 8px rgba(0,0,0,0.6)" }}
            >
              Join the Game
            </p>
            <h1
              className="text-3xl md:text-4xl text-cream mb-4"
              style={{
                fontFamily: "'DM Serif Display', serif",
                textShadow: "0 2px 12px rgba(0,0,0,0.7), 0 1px 4px rgba(0,0,0,0.4)",
              }}
            >
              Start Your Quest
            </h1>
          </motion.div>

          {/* Progress indicator */}
          <div className="flex items-center justify-center gap-2 mb-8">
            {[1, 2, 3].map((s) => (
              <div key={s} className="flex items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-all duration-300 ${
                    s === step
                      ? "bg-gold-warm text-cream scale-110"
                      : s < step
                        ? "bg-emerald-deep text-cream"
                        : "bg-cream/20 text-cream/50"
                  }`}
                >
                  {s < step ? <CheckCircle className="w-4 h-4" /> : s}
                </div>
                {s < 3 && (
                  <div
                    className={`w-8 md:w-12 h-0.5 transition-colors duration-300 ${
                      s < step ? "bg-emerald-deep" : "bg-cream/20"
                    }`}
                  />
                )}
              </div>
            ))}
          </div>

          <GlassCard variant="heavy" className="p-6 md:p-10 overflow-hidden">
            <AnimatePresence mode="wait" custom={direction}>
              {/* STEP 1: What brings you here? */}
              {step === 1 && (
                <motion.div
                  key="step1"
                  custom={direction}
                  variants={stepVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                >
                  <h2
                    className="text-xl md:text-2xl text-emerald-deep mb-2"
                    style={{ fontFamily: "'DM Serif Display', serif" }}
                  >
                    What are you playing for?
                  </h2>
                  <p className="text-foreground/75 mb-6">
                    Pick the path that fits. I read every inquiry myself.
                  </p>
                  <div className="mb-6 rounded-xl border border-[#f2a07b]/50 bg-[#f2a07b]/10 px-4 py-3 text-sm text-foreground/85 leading-relaxed">
                    <strong className="text-emerald-deep">Want to work at Amora?</strong> We're hiring. See the{" "}
                    <a
                      href="https://amora.regencivics.earth/roles"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 text-emerald-deep hover:text-gold-warm"
                    >
                      open roles in the Amora Game
                    </a>
                    {" "}or{" "}
                    <a
                      href="https://amora.cr/work-with-us/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 text-emerald-deep hover:text-gold-warm"
                    >
                      propose your own work
                    </a>
                    , or pick <em>Something else</em> below and tell me what you'd bring.
                  </div>

                  <div className="space-y-3">
                    {inquiryOptions.map((option) => {
                      const Icon = option.icon;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            setFormData({ ...formData, inquiryType: option.value });
                          }}
                          className={`w-full text-left p-4 rounded-xl border-2 transition-all duration-200 ${
                            formData.inquiryType === option.value
                              ? "border-emerald-deep bg-sage-light/50 dark:bg-emerald-deep/10"
                              : "border-gray-200 dark:border-gray-700 hover:border-gold-warm/50 bg-white/50 dark:bg-white/5"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                formData.inquiryType === option.value
                                  ? "bg-emerald-deep text-cream"
                                  : "bg-sage-light/60 text-emerald-deep"
                              }`}
                            >
                              <Icon className="w-5 h-5" />
                            </div>
                            <div className="flex-1">
                              <span className="font-semibold text-emerald-deep block">
                                {option.label}
                              </span>
                              <span className="text-foreground/75 block mt-0.5">
                                {option.description}
                              </span>
                              {option.minimum && (
                                <span className="text-gold-warm text-sm font-medium block mt-1">
                                  {option.minimum}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex justify-end mt-8">
                    <Button
                      onClick={goNext}
                      disabled={!formData.inquiryType}
                      className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream font-semibold px-6 h-11 disabled:opacity-40"
                    >
                      Continue
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                  </div>
                </motion.div>
              )}

              {/* STEP 2: Tell me about your project */}
              {step === 2 && (
                <motion.div
                  key="step2"
                  custom={direction}
                  variants={stepVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                >
                  <h2
                    className="text-xl md:text-2xl text-emerald-deep mb-2"
                    style={{ fontFamily: "'DM Serif Display', serif" }}
                  >
                    Tell me about your vision
                  </h2>
                  <p className="text-foreground/75 mb-6">
                    The more context you share, the better I can understand if we're a good fit.
                  </p>

                  {/* Minimum acknowledgment for high-value services */}
                  {(formData.inquiryType === "village-consulting" || formData.inquiryType === "one-on-one-coaching") && (
                    <div className="bg-gold-warm/10 border border-gold-warm/30 rounded-xl p-4 mb-6">
                      <p className="text-sm text-foreground/80 leading-relaxed">
                        {formData.inquiryType === "village-consulting" ? (
                          <>
                            <strong className="text-emerald-deep">Village Consulting</strong> is a 3 month minimum engagement
                            starting at $20,000. This includes delivery of a complete economic, legal, organisational, and
                            governance framework, along with a working website for your project.
                          </>
                        ) : (
                          <>
                            <strong className="text-emerald-deep">1-on-1 Coaching</strong> is a 1 year minimum commitment
                            with a $15,000+ investment. Complete satisfaction or your money back.
                          </>
                        )}
                      </p>
                    </div>
                  )}

                  <div className="space-y-5">
                    <div>
                      <label className="block font-semibold text-emerald-deep mb-1.5">
                        What do you hope to achieve? *
                      </label>
                      <textarea
                        value={formData.goals}
                        onChange={(e) => setFormData({ ...formData, goals: e.target.value })}
                        rows={3}
                        className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/70 dark:bg-white/5 focus:border-emerald-deep focus:ring-2 focus:ring-emerald-deep/20 outline-none transition-all resize-none text-foreground"
                        placeholder="Describe your vision, the outcomes you're looking for, and any timeline considerations..."
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-emerald-deep mb-1.5">
                        Tell me more about your project or situation *
                      </label>
                      <textarea
                        value={formData.message}
                        onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                        rows={4}
                        className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/70 dark:bg-white/5 focus:border-emerald-deep focus:ring-2 focus:ring-emerald-deep/20 outline-none transition-all resize-none text-foreground"
                        placeholder="Share the context: where you are now, what you've tried, what's calling you forward..."
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-emerald-deep mb-1.5">
                        Your Website or Project Link
                        <span className="text-foreground/60 font-normal ml-1">(optional)</span>
                      </label>
                      <input
                        type="url"
                        value={formData.website}
                        onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                        className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/70 dark:bg-white/5 focus:border-emerald-deep focus:ring-2 focus:ring-emerald-deep/20 outline-none transition-all text-foreground"
                        placeholder="https://..."
                      />
                    </div>
                  </div>

                  <div className="flex justify-between mt-8">
                    <Button
                      variant="outline"
                      onClick={goBack}
                      className="border-emerald-deep/30 text-emerald-deep hover:bg-emerald-deep/5 h-11 px-5"
                    >
                      <ArrowLeft className="w-4 h-4 mr-2" />
                      Back
                    </Button>
                    <Button
                      onClick={goNext}
                      disabled={!formData.message.trim()}
                      className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream font-semibold px-6 h-11 disabled:opacity-40"
                    >
                      Continue
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                  </div>
                </motion.div>
              )}

              {/* STEP 3: Your details */}
              {step === 3 && (
                <motion.div
                  key="step3"
                  custom={direction}
                  variants={stepVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                >
                  <h2
                    className="text-xl md:text-2xl text-emerald-deep mb-2"
                    style={{ fontFamily: "'DM Serif Display', serif" }}
                  >
                    Almost there
                  </h2>
                  <p className="text-foreground/75 mb-6">
                    How should I reach you?
                  </p>

                  <div className="space-y-5">
                    <div>
                      <label className="block font-semibold text-emerald-deep mb-1.5">
                        Your Name *
                      </label>
                      <input
                        type="text"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/70 dark:bg-white/5 focus:border-emerald-deep focus:ring-2 focus:ring-emerald-deep/20 outline-none transition-all text-foreground"
                        placeholder="Your full name"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-emerald-deep mb-1.5">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/70 dark:bg-white/5 focus:border-emerald-deep focus:ring-2 focus:ring-emerald-deep/20 outline-none transition-all text-foreground"
                        placeholder="you@example.com"
                      />
                    </div>
                  </div>

                  {/* Error */}
                  {error && (
                    <div className="flex items-center gap-2 text-emerald-deep text-sm bg-sage-light/60 border border-emerald-deep/20 p-3 rounded-xl mt-5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      {error}
                    </div>
                  )}

                  <div className="flex justify-between mt-8">
                    <Button
                      variant="outline"
                      onClick={goBack}
                      className="border-emerald-deep/30 text-emerald-deep hover:bg-emerald-deep/5 h-11 px-5"
                    >
                      <ArrowLeft className="w-4 h-4 mr-2" />
                      Back
                    </Button>
                    <Button
                      onClick={handleSubmit}
                      disabled={submitMutation.isPending || !formData.name.trim() || !formData.email.trim()}
                      className="bg-gold-warm hover:bg-gold-warm/90 text-cream font-semibold px-8 h-12 text-base disabled:opacity-40"
                    >
                      {submitMutation.isPending ? (
                        "Sending..."
                      ) : (
                        <>
                          <Send className="w-4 h-4 mr-2" />
                          Submit Inquiry
                        </>
                      )}
                    </Button>
                  </div>

                  <p className="text-xs text-foreground/50 text-center mt-5">
                    I review each inquiry personally. If there's a good fit, I'll respond
                    within a few business days.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </GlassCard>
        </div>
      </section>
    </ParallaxPage>
  );
}
