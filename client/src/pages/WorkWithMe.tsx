/*
 * Work With Me page: Parallax bg. Glassmorphic service cards.
 * Prominent pricing and minimums to filter quality leads.
 * Contact form links instead of Calendly. Rye's voice. No em-dashes.
 */

import { motion } from "framer-motion";
import { ArrowRight, Sprout, Heart, CheckCircle2, Clock, Calendar, FileText, Globe, Users, Shield, UserPlus, LayoutDashboard, Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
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

const scaleUp = {
  hidden: { opacity: 0, y: 40, scale: 0.95 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { delay: i * 0.15, duration: 0.6, ease: "easeOut" as const },
  }),
};

const BG = "/storage/multiplayer/legacy/nonIqqwLBIZblDqf.png";

const services = [
  {
    icon: Sprout,
    title: "Design Your Infinite Game",
    subtitle: "Regenerative village economy design, for communities, organizations, and visionaries",
    price: "$20,000+",
    commitment: "3 Month Engagement",
    deliverable:
      "Full delivery of your economic, legal, organizational, and governance framework (the complete GAME), plus a working website where you and every incoming player can find their place and start contributing. Everything you need to begin coordinating as a team.",
    description:
      "I spent a decade co-creating SEEDS, Hypha, and the NeighborGood framework. I bring that experience to help communities design regenerative economic systems, governance structures, and village-scale infrastructure that works for real people.",
    features: [
      "Village economy design and currency systems",
      "Decentralized governance frameworks",
      "Community land trust and stewardship models",
      "NeighbourGood blueprint customization",
      "Regenerative project strategy and roadmapping",
      "Stakeholder alignment and facilitation",
    ],
    idealFor:
      "Intentional communities, ecovillages, land projects, regenerative organizations, municipalities exploring regenerative economics, and impact investors.",
  },
  {
    icon: Heart,
    title: "The Full Life Reset",
    subtitle: "Private 1-on-1 holistic coaching, for individuals ready to reclaim their vitality",
    price: "$15,000+",
    commitment: "1 Year Program",
    deliverable:
      "A complete life reset. My ongoing connection and support with your holistic wellbeing across physical, mental, emotional, and spiritual dimensions. This is a deep, sustained relationship with a guarantee behind it: complete satisfaction or your money back.",
    description:
      "Using the terrain model of health, natural hygiene principles, and years of personal practice and study, I guide people through holistic health transformation. We work through diet, fasting, detoxification, and lifestyle redesign until you understand how your body actually works and have created the conditions for it to heal.",
    features: [
      "Terrain model health assessment",
      "Personalized fasting and detox protocols",
      "Whole food transition guidance",
      "Natural hygiene lifestyle design",
      "Ongoing accountability and support",
      "Operation Life Hack coaching framework",
    ],
    idealFor:
      "People dealing with chronic health challenges, those transitioning to a whole-food plant-based lifestyle, and anyone ready to take radical responsibility for their health.",
  },
];

const processSteps = [
  {
    step: "01",
    title: "Submit an Inquiry",
    desc: "Fill out the inquiry form with your vision, goals, and situation. It helps me understand whether we're a good fit before we invest time in a conversation.",
  },
  {
    step: "02",
    title: "Discovery Conversation",
    desc: "If there's alignment, I'll reach out to schedule a call. No pressure and no sales pitch, just genuine exploration of how we might work together.",
  },
  {
    step: "03",
    title: "Custom Proposal",
    desc: "From our conversation I'll create a tailored engagement plan with clear deliverables, timeline, and investment. Every engagement is unique because every community and person is unique.",
  },
  {
    step: "04",
    title: "Deep Collaboration",
    desc: "We work closely, whether that's designing your village economy, facilitating community governance, or guiding your health transformation. I bring my full presence and experience to every session.",
  },
];

export default function WorkWithMe() {
  return (
    <ParallaxPage bgImage={BG} speed={0.3} overlay="rgba(0,0,0,0.1)">
      {/* Hero */}
      <section className="pt-28 pb-16 md:pt-36 md:pb-20">
        <div className="container text-center">
          <GlassCard variant="light" className="p-8 md:p-12 max-w-3xl mx-auto">
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-gold-warm text-sm uppercase tracking-[0.25em] mb-3"
            >
              Play With Me
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="text-3xl md:text-5xl text-emerald-deep mb-4"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              Three Ways to Play
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="text-foreground/85 max-w-lg mx-auto leading-relaxed"
              style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: "1.3rem",
              }}
            >
              Most people play with me from a stage. I also take an extremely
              limited number of village and coaching Games each year, with real
              prices and real commitments posted up front.
            </motion.p>
          </GlassCard>
        </div>
      </section>

      {/* The main way to play: speaking */}
      <section className="py-8 md:py-12">
        <div className="container max-w-4xl">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.5 }}
          >
            <GlassCard variant="heavy" className="p-6 md:p-10">
              <span className="inline-block mb-5 bg-gold-warm/15 text-emerald-deep text-xs font-semibold uppercase tracking-wider px-3 py-1.5 rounded-full">
                The main way to play with me
              </span>
              <div className="flex flex-col md:flex-row md:items-center gap-5">
                <div className="w-14 h-14 rounded-xl bg-gold-warm/15 flex items-center justify-center shrink-0">
                  <Mic className="w-6 h-6 text-gold-warm" />
                </div>
                <div className="flex-1">
                  <h2
                    className="text-2xl md:text-3xl text-emerald-deep mb-2"
                    style={{ fontFamily: "'DM Serif Display', serif" }}
                  >
                    Your Stage
                  </h2>
                  <p className="text-foreground/85 leading-relaxed text-base md:text-lg">
                    Book me to speak about governance, coordination, and how to
                    design infinite Games for whatever beautiful thing you're
                    trying to coordinate humans to do. Keynotes, workshops,
                    podcasts, and multi-day intensives.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 mt-6">
                <Link href="/speaking">
                  <Button className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream h-11 px-6 w-full sm:w-auto">
                    See Talks & Formats
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>
                <Link href="/contact">
                  <Button variant="outline" className="border-emerald-deep text-emerald-deep hover:bg-emerald-deep hover:text-cream h-11 px-6 w-full sm:w-auto">
                    Book Me to Speak
                  </Button>
                </Link>
              </div>
            </GlassCard>
          </motion.div>
        </div>
      </section>

      {/* By invitation: the two deep games */}
      <section className="pt-10 md:pt-14">
        <div className="container max-w-4xl text-center">
          <GlassCard variant="light" className="inline-block px-8 py-5">
            <p className="text-gold-warm text-sm uppercase tracking-[0.2em] mb-1">Very limited spots</p>
            <h2 className="text-2xl md:text-3xl text-emerald-deep" style={{ fontFamily: "'DM Serif Display', serif" }}>
              Two Deeper Games
            </h2>
            <p className="text-foreground/80 mt-2 max-w-xl mx-auto">
              I take an extremely limited number of these each year, so every one gets my full presence.
            </p>
          </GlassCard>
        </div>
      </section>

      {/* Services */}
      <section className="py-16 md:py-24">
        <div className="container max-w-4xl">
          <div className="space-y-10">
            {services.map((service, si) => (
              <motion.div
                key={service.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: "-60px" }}
                variants={scaleUp}
                custom={si}
              >
                <GlassCard variant="heavy" className="p-6 md:p-10">
                  {/* Pricing banner */}
                  <motion.div
                    className="bg-emerald-deep/10 border border-emerald-deep/20 rounded-xl p-4 mb-6 text-center"
                    initial={{ opacity: 0, scale: 0.9 }}
                    whileInView={{ opacity: 1, scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.3, type: "spring", stiffness: 200, damping: 20 }}
                  >
                    <span
                      className="text-3xl md:text-4xl text-emerald-deep font-bold block mb-1"
                      style={{ fontFamily: "'DM Serif Display', serif" }}
                    >
                      {service.price}
                    </span>
                    <span className="text-gold-warm font-semibold text-sm uppercase tracking-wider">
                      {service.commitment}
                    </span>
                    <span className="block mt-2 text-emerald-deep/80 text-xs font-semibold uppercase tracking-wider">
                      Very limited spots each year
                    </span>
                    {service.price === "$15,000+" && (
                      <motion.span
                        className="inline-block mt-2 bg-gold-warm/15 text-gold-warm text-xs font-semibold px-3 py-1 rounded-full"
                        animate={{ scale: [1, 1.05, 1] }}
                        transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                      >
                        Satisfaction Guaranteed
                      </motion.span>
                    )}
                  </motion.div>

                  <div className="flex items-start gap-4 mb-4">
                    <div className="w-14 h-14 rounded-xl bg-sage-light/80 flex items-center justify-center shrink-0">
                      <service.icon className="w-6 h-6 text-emerald-deep" />
                    </div>
                    <div>
                      <h2
                        className="text-2xl md:text-3xl text-emerald-deep"
                        style={{ fontFamily: "'DM Serif Display', serif" }}
                      >
                        {service.title}
                      </h2>
                      <p
                        className="text-gold-warm mt-1"
                        style={{
                          fontFamily: "'Cormorant Garamond', serif",
                          fontStyle: "italic",
                        }}
                      >
                        {service.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* What you get */}
                  <GlassCard variant="light" className="p-4 mb-6">
                    <p className="text-emerald-deep leading-relaxed">
                      <strong>What you get:</strong> {service.deliverable}
                    </p>
                  </GlassCard>

                  <p className="text-foreground/85 leading-relaxed mb-6 text-base md:text-lg">
                    {service.description}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                    {service.features.map((f) => (
                      <div key={f} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-gold-warm mt-0.5 shrink-0" />
                        <span className="text-foreground/80">{f}</span>
                      </div>
                    ))}
                  </div>

                  <GlassCard variant="light" className="p-4 mb-6">
                    <p className="text-emerald-deep">
                      <strong>Ideal for:</strong> {service.idealFor}
                    </p>
                  </GlassCard>

                  <Link href="/contact">
                    <Button className="bg-emerald-deep hover:bg-emerald-deep/90 text-cream h-11 px-6">
                      Submit an Inquiry
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                  </Link>
                </GlassCard>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Engagement Timelines */}
      <section className="py-16 md:py-24">
        <div className="container max-w-4xl">
          <div className="text-center mb-12">
            <GlassCard variant="light" className="inline-block px-8 py-4">
              <motion.h2
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="text-3xl md:text-4xl text-emerald-deep"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                What the Journey Looks Like
              </motion.h2>
            </GlassCard>
          </div>

          {/* Village Consulting Timeline */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="mb-12"
          >
            <GlassCard variant="heavy" className="p-6 md:p-10">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-lg bg-sage-light/80 flex items-center justify-center">
                  <Sprout className="w-5 h-5 text-emerald-deep" />
                </div>
                <h3
                  className="text-2xl text-emerald-deep"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  Village Consulting: 90-Day Engagement
                </h3>
              </div>

              <div className="relative">
                {/* Timeline line */}
                <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-gradient-to-b from-emerald-deep/40 via-gold-warm/40 to-emerald-deep/40 hidden md:block" />

                <div className="space-y-6">
                  {[
                    {
                      week: "Week 1",
                      title: "Deep Discovery",
                      icon: FileText,
                      desc: "I gather everything about your situation. Your land, your people, your vision, your constraints. We meet and I start building a complete picture of where you are and where you want to go.",
                    },
                    {
                      week: "Weeks 2-4",
                      title: "Framework Design",
                      icon: LayoutDashboard,
                      desc: "Weekly meetings to deliver updates and discuss. I design your economic model, governance structure, and organizational framework. Each week you see new results and we refine together.",
                    },
                    {
                      week: "Weeks 5-8",
                      title: "Legal & Governance",
                      icon: Shield,
                      desc: "Legal structures, conflict evolution processes, member onboarding and offboarding systems. The operational backbone that makes your community resilient and self-governing.",
                    },
                    {
                      week: "Weeks 9-11",
                      title: "Website & Platform",
                      icon: Globe,
                      desc: "A working website where investors, contributors, residents, and business owners can learn how to progress, get involved, and add value to your project.",
                    },
                    {
                      week: "Week 12",
                      title: "Full Delivery",
                      icon: Users,
                      desc: "Everything you need for your GAME: economic design, legal structures, organisation, governance, conflict evolution, member flows, and the working website pulling it all together. You're ready to coordinate as a team.",
                    },
                  ].map((item, i) => (
                    <motion.div
                      key={item.week}
                      initial={{ opacity: 0, x: -20 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: i * 0.1, duration: 0.4 }}
                      className="flex gap-4 md:gap-6 relative"
                    >
                      <div className="shrink-0 w-10 h-10 rounded-full bg-emerald-deep/10 border-2 border-emerald-deep/30 flex items-center justify-center z-10 bg-white">
                        <item.icon className="w-4 h-4 text-emerald-deep" />
                      </div>
                      <div className="flex-1 pb-2">
                        <span className="text-gold-warm text-sm font-semibold uppercase tracking-wider">{item.week}</span>
                        <h4 className="text-emerald-deep font-semibold text-lg" style={{ fontFamily: "'DM Serif Display', serif" }}>{item.title}</h4>
                        <p className="text-foreground/80 leading-relaxed mt-1">{item.desc}</p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </GlassCard>
          </motion.div>

          {/* Health Coaching Timeline */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >
            <GlassCard variant="heavy" className="p-6 md:p-10">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-lg bg-sage-light/80 flex items-center justify-center">
                  <Heart className="w-5 h-5 text-emerald-deep" />
                </div>
                <h3
                  className="text-2xl text-emerald-deep"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  Health Coaching: 12-Month Transformation
                </h3>
              </div>

              <p className="text-foreground/85 leading-relaxed mb-6">
                Based on my Operation Life Hack framework. This is a full life reset across physical, mental, emotional, and spiritual dimensions. We start with a complete holistic overview covering hormones, blood work, mindset, habits, nutrition, pH balance, allergies, relationships, and thought patterns.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { season: "Nourish", title: "Nutrient Loading", desc: "Whole-foods plant-based eating, gut reset, and building the reserves your body heals with" },
                  { season: "Clear", title: "Fasting & Cleansing", desc: "Guided fasting cycles, breath work, and deep rest, tuned to your body at every step" },
                  { season: "Rebuild", title: "Gut & Strength", desc: "Probiotic foods, raw seasons, and the return of movement and physical strength" },
                  { season: "Sustain", title: "Your New Baseline", desc: "A maintenance rhythm you own, with the habits and understanding to keep it" },
                ].map((item, i) => (
                  <motion.div
                    key={item.season}
                    initial={{ opacity: 0, scale: 0.9 }}
                    whileInView={{ opacity: 1, scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.05, duration: 0.3 }}
                    className="bg-emerald-deep/5 border border-emerald-deep/10 rounded-lg p-3"
                  >
                    <span className="text-gold-warm text-sm font-semibold uppercase tracking-wider">{item.season}</span>
                    <h4 className="text-emerald-deep font-semibold mt-0.5">{item.title}</h4>
                    <p className="text-foreground/75 text-sm leading-relaxed mt-1">{item.desc}</p>
                  </motion.div>
                ))}
              </div>
              <p className="text-foreground/60 text-sm leading-relaxed mt-4">
                The year moves through repeating seasons of nourishing, clearing,
                and rebuilding. The full month-by-month protocol is personal to
                your body and history; we map it together in the first weeks.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row gap-4">
                <GlassCard variant="light" className="p-4 flex-1">
                  <p className="text-emerald-deep">
                    <strong>What you get every week:</strong> Weekly 1-on-1 coaching sessions, personalized meal plans, tailored supplement regimens, practice and lifestyle plans, and direct coaching support via text/call during critical moments.
                  </p>
                </GlassCard>
                <GlassCard variant="light" className="p-4 flex-1">
                  <p className="text-emerald-deep">
                    <strong>Satisfaction guarantee:</strong> If after 3 months you're unsatisfied, 75% refund with no questions asked. Prorated refund available at any 3-month interval after that.
                  </p>
                </GlassCard>
              </div>
            </GlassCard>
          </motion.div>
        </div>
      </section>



      {/* Process */}
      <section className="py-16 md:py-24">
        <div className="container max-w-3xl">
          <GlassCard variant="light" className="p-8 md:p-12">
            <div className="text-center mb-10">
              <h2
                className="text-3xl md:text-4xl text-emerald-deep mb-4"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                How It Works
              </h2>
              <p className="text-foreground/85 text-lg">
                A simple, human-centered process.
              </p>
            </div>

            <div className="space-y-8">
              {processSteps.map((item, i) => (
                <motion.div
                  key={item.step}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, margin: "-40px" }}
                  variants={fadeUp}
                  custom={i}
                  className="flex gap-5"
                >
                  <div className="shrink-0">
                    <span
                      className="text-3xl text-gold-warm/40 font-bold"
                      style={{ fontFamily: "'DM Serif Display', serif" }}
                    >
                      {item.step}
                    </span>
                  </div>
                  <div>
                    <h3
                      className="text-lg text-emerald-deep mb-1"
                      style={{ fontFamily: "'DM Serif Display', serif" }}
                    >
                      {item.title}
                    </h3>
                    <p className="text-foreground/80 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          </GlassCard>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-16 md:py-24">
        <div className="container max-w-3xl">
          <div className="text-center mb-10">
            <GlassCard variant="light" className="inline-block px-8 py-4">
              <motion.h2
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="text-3xl md:text-4xl text-emerald-deep"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Common Questions
              </motion.h2>
            </GlassCard>
          </div>

          <div className="space-y-4">
            {[
              {
                q: "What's the time commitment on my end?",
                a: "For village consulting, expect 2 to 3 hours per week for meetings and review. For health coaching, plan a weekly 60 to 90 minute session plus daily practice. Both require your active participation; this is collaborative work.",
              },
              {
                q: "Do you work with communities outside the US?",
                a: "Yes. I've worked across 100+ countries through SEEDS and Hypha. Village consulting and coaching happen remotely with occasional in-person visits depending on the project. Time zones are never a barrier.",
              },
              {
                q: "What if I'm not sure which offering I need?",
                a: "Submit an inquiry and tell me what's on your mind. The discovery conversation is free and carries no obligation. Together we'll figure out whether village consulting, coaching, or something else entirely is the right fit.",
              },
              {
                q: "What does the satisfaction guarantee cover?",
                a: "For health coaching: if after 3 months you're unsatisfied with the process, you get a 75% refund with no questions asked. After that, prorated refunds are available at each 3-month interval. I stand behind this work because I've seen what it does.",
              },
              {
                q: "Can I start with a smaller engagement?",
                a: "The minimums exist because real transformation takes sustained commitment. A 2-week sprint would shortchange us both. That said, I'm open to speaking engagements and workshops at different price points.",
              },
              {
                q: "What makes your approach different?",
                a: "I've built what I teach. SEEDS, Hypha, and The Heart Collaborative are real systems used by real people in real communities. I bring a decade of hands-on experience designing regenerative economies, with the scars and lessons to match.",
              },
              {
                q: "How quickly can we start?",
                a: "I work with a small number of clients at a time. After your inquiry I'll respond within a few business days, and most engagements begin within 2 to 4 weeks of the first conversation.",
              },
            ].map((faq, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-30px" }}
                transition={{ delay: i * 0.05, duration: 0.4 }}
              >
                <GlassCard variant="medium" className="p-5 md:p-6">
                  <h3
                    className="text-emerald-deep font-semibold text-base md:text-lg mb-2"
                    style={{ fontFamily: "'DM Serif Display', serif" }}
                  >
                    {faq.q}
                  </h3>
                  <p className="text-foreground/80 leading-relaxed">
                    {faq.a}
                  </p>
                </GlassCard>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-20 md:py-28">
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
                Ready When
                <br />
                You Are
              </motion.h2>
              <motion.p
                variants={fadeUp}
                custom={1}
                className="text-cream/85 mb-8 leading-relaxed"
                style={{
                  fontFamily: "'Cormorant Garamond', serif",
                  fontSize: "1.3rem",
                }}
              >
                The Regenerative Renaissance needs all of us playing. If you're
                ready for the next level, for your community or for your health,
                I'm here to walk alongside you.
              </motion.p>
              <motion.div variants={fadeUp} custom={2}>
                <Link href="/contact">
                  <Button
                    size="lg"
                    className="bg-gold-warm hover:bg-gold-warm/90 text-cream font-semibold px-10 h-12 text-base"
                  >
                    Start Your Quest
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>
              </motion.div>
            </motion.div>
          </GlassCard>
        </div>
      </section>

      <div className="h-20" />
    </ParallaxPage>
  );
}
