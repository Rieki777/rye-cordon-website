/*
 * Work with me: six ways to work and play with Rye. A trail down the golden
 * painting through the six characters, in the order questData gives them on
 * every page: the Storyteller first, then the Village Game Designer. After
 * them, how a game with him begins, what people ask, and the choice.
 * Styles: styles/work.css. Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, ArrowUpRight, ShieldCheck } from "lucide-react";
import { Clearing, Eyebrow, JournalPage, Plate, Polaroid, Ticks } from "@/components/journal/Journal";
import { TrailIndex, TrailMap, Waypoint } from "@/components/expedition/Trail";
import FeaturedCourse from "@/components/FeaturedCourse";
import { asWho, characterById, characters, smallImage, type Character, type PathId } from "@/components/quest/questData";
import VillageGame from "@/components/work/VillageGame";
import { MeAs, Next, PLAN_FIRST, PriceTag, Sheet, Tag, numeral, onPaper, srcSet } from "@/components/work/bits";
import { COUPLES } from "@/data/couples";
import { OFFERS } from "@/data/facts";
import "@/styles/work.css";

/** "The Village Game Designer" on its card, "Village Game Designer" in a list */
const short = (c: Character) => c.name.replace(/^The /, "");

const STOPS = characters.map((c) => ({ id: c.id, n: numeral(c.id), name: short(c) }));

/** where each picture sits in its small round frame */
const FACE: Record<PathId, string> = { stage: "50% 45%", village: "72% 45%", seeker: "88% 20%", couple: "44% 60%", crew: "42% 60%", wildcard: "82% 60%" };

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo" data-paper={onPaper(href)}>
      {children}
      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Hero() {
  return (
    <header className="ex-card ww-hero">
      <div className="ww-hero-top">
        <figure className="ww-me">
          <span className="ww-me-frame">
            <img src="/images/rye-portrait.webp" alt="Rye Cordon" width={480} height={893} fetchPriority="high" decoding="sync" />
          </span>
          <span className="mpe-hand ww-me-hi" aria-hidden="true">
            hi, it's Rye.
            <br />
            the real one.
          </span>
          <figcaption>
            Rye (Rieki) Cordon
            <span>Game designer for real life</span>
          </figcaption>
        </figure>
        <div className="ww-hero-words">
          <Eyebrow>Work with Rye Cordon</Eyebrow>
          <h1 className="mpe-display ww-h1">
            Six ways to work <span className="mpe-gold-text">and play with me.</span>
          </h1>
          <p className="mpe-serif-italic jr-lede">Each one is a different game. Pick yours and we'll co-create the rest.</p>
          <div className="jr-body">
            <p>
              Most people meet me on a stage. A few villages each year bring me in to design their game, and a few people walk a
              whole year beside me. Prices are right on the cards, so you can choose with your eyes open.
            </p>
          </div>
          <div className="jr-actions">
            <a href="#stage" className="mpe-btn mpe-btn-gold">
              Meet the characters
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
            </a>
            <Link href="/contact" className="mpe-btn mpe-btn-ghost">
              Write to me
            </Link>
          </div>
        </div>
      </div>

      <nav className="ww-cast" aria-label="The six characters">
        <ol>
          {characters.map((c) => (
            <li key={c.id} style={{ ["--c" as string]: c.accent }}>
              <a href={`#${c.id}`}>
                <span className="ww-cast-art">
                  <img src={smallImage(c)} alt="" width={560} height={305} decoding="async" style={{ objectPosition: FACE[c.id] }} />
                </span>
                <span className="ww-cast-name">{short(c)}</span>
                <span className="ww-cast-tag">
                  <Tag c={c} />
                </span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <span className="ww-start-pin" data-pin="center" aria-hidden="true" />
    </header>
  );
}

function Storyteller() {
  const c = characterById("stage");
  return (
    <Waypoint id="stage" n={numeral("stage")} color={c.accent} side="left" width={1040} label={c.name} className="ww-stop">
      <div className="ww-split">
        <div className="ww-stage-art">
          <Plate src={c.image} srcSet={srcSet(c)} sizes="(min-width: 960px) 460px, 88vw" width={1100} height={600} alt={c.imageAlt} />
          <Polaroid
            src="/images/rye-speaking-sm.webp"
            width={720}
            height={483}
            tilt={3}
            alt="Rye speaking on stage with a microphone, a slide about meeting human needs behind him"
            caption="me, mid-story"
          />
        </div>
        <div className="ww-words">
          <Eyebrow>The most common way we meet</Eyebrow>
          <MeAs c={c} />
          <p className="ww-calling">Bring me to your stage.</p>
          <div className="jr-body">
            <p>
              I speak about governance, coordination, and how to design infinite games for whatever beautiful thing you're trying to
              get humans to do together. People leave with a new way of seeing their own village, team or movement, and a few moves
              they can make on Monday.
            </p>
          </div>
          <div className="jr-actions">
            <Link href="/contact?path=stage" className="mpe-btn mpe-btn-gold">
              {c.cta}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link href="/speaking" className="mpe-btn mpe-btn-ghost">
              Talks and formats
            </Link>
          </div>
          <Next>I read every request myself and write back within a few business days.</Next>
        </div>
      </div>
      <Sheet
        stats={[
          { k: "Quest length", v: "An hour to a few days" },
          { k: "Party", v: "Your whole room" },
          { k: "Formats", v: "Keynote, workshop, podcast, intensive" },
        ]}
      />
      <section className="ww-course" aria-labelledby="course-title">
        <h3 id="course-title" className="mpe-display ww-h3">
          Watch me teach.
        </h3>
        <p className="ww-course-line">
          My intro course on DAOs: organizations their members run together online.
        </p>
        <FeaturedCourse compact />
      </section>
    </Waypoint>
  );
}

const SEASONS = [
  { n: "Nourish", t: "Nutrient loading", d: "Whole-food plant-based eating, a gut reset, and building the reserves your body heals with." },
  { n: "Clear", t: "Fasting and cleansing", d: "Guided fasting cycles, breath work and deep rest, tuned to your body at every step." },
  { n: "Rebuild", t: "Gut and strength", d: "Probiotic foods, raw seasons, and the return of movement and physical strength." },
  { n: "Sustain", t: "Your new baseline", d: "A maintenance rhythm you own, with the habits and understanding to keep it." },
];

const WEEKLY = [
  "A 1-on-1 coaching session",
  "Personal meal plans",
  "A supplement regimen made for you",
  "Practice and lifestyle plans",
  "Direct support by text or call in the hard moments",
];

function Guide() {
  const c = characterById("seeker");
  return (
    <Waypoint id="seeker" n={numeral("seeker")} color={c.accent} side="right" width={1040} label={c.name} className="ww-stop">
      <Plate src={c.image} srcSet={srcSet(c)} sizes="(min-width: 1100px) 940px, 92vw" width={1100} height={600} alt={c.imageAlt} position="50% 34%" className="ww-plate-wide">
        <span className="ww-stamp is-left" aria-hidden="true">
          Very
          <br />
          limited
        </span>
      </Plate>
      <div className="ww-offer">
        <div className="ww-words">
          <Eyebrow>A few people at a time</Eyebrow>
          <MeAs c={c} />
          <p className="ww-calling">A full life reset, side by side.</p>
          <div className="jr-body">
            <p>
              Private 1-on-1 holistic coaching across body, mind and spirit, for one year. We work through diet, fasting, detox and
              how you live, until you understand how your body actually works and you've set up the conditions for it to heal.
            </p>
            <p>
              I use the terrain model of health, natural hygiene and years of my own practice and study, built into my
              Operation Life Hack framework.
            </p>
          </div>
        </div>
        <aside className="ww-price" aria-label="What the year costs">
          <PriceTag price={OFFERS.guide.price} line={`${OFFERS.guide.length}, 1-on-1`} />
          <Link href="/contact?path=seeker" className="mpe-btn mpe-btn-gold">
            {c.cta}
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Next>{PLAN_FIRST}</Next>
          <p className="ww-health">I'm a coach, not a doctor. Nothing here is medical advice, so keep your own doctor in the loop.</p>
        </aside>
      </div>
      <Sheet
        stats={[
          { k: "Quest length", v: "1 year" },
          { k: "Party", v: "You and me" },
          { k: "Your part", v: "60 to 90 min a week, plus daily practice" },
        ]}
      />
      <p className="ww-for">
        <b>Made for</b> chronic health challenges, a whole-food plant-based shift, and radical ownership of your health.
      </p>

      <section className="ww-year" aria-labelledby="year-title">
        <h3 id="year-title" className="mpe-display ww-h3">
          The year moves in seasons.
        </h3>
        <p className="ww-year-line">
          We start with a full picture of you: hormones, blood work, habits, nutrition, allergies, relationships and thought
          patterns. Then we map your months together.
        </p>
        <ol className="ww-seasons">
          {SEASONS.map((s) => (
            <li key={s.n}>
              <h4>
                {s.n} <span>{s.t}</span>
              </h4>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="ww-weekly">
        <div>
          <h3 className="jr-h3">Every week you get</h3>
          <Ticks items={WEEKLY} />
        </div>
        <div className="ww-promise">
          <h3>
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            Refund guarantee
          </h3>
          <p>{c.promise} I stand behind this work because I've seen what it does.</p>
        </div>
      </div>
    </Waypoint>
  );
}

function WeddingGardeners() {
  const c = characterById("couple");
  return (
    <Waypoint id="couple" n={numeral("couple")} color={c.accent} side="left" width={1040} label={c.name} className="ww-stop">
      <div className="ww-split">
        <Plate src={c.image} srcSet={srcSet(c)} sizes="(min-width: 960px) 460px, 88vw" width={1100} height={600} alt={c.imageAlt} />
        <div className="ww-words">
          <Eyebrow>One or two couples a year</Eyebrow>
          <MeAs c={c} />
          <p className="ww-calling">{COUPLES.title.join(" ")}</p>
          <div className="jr-body">
            <p>{c.blurb}</p>
          </div>
          <div className="jr-actions">
            <Link href="/couples" className="mpe-btn mpe-btn-gold">
              See how we do it
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link href="/contact?path=couple" className="mpe-btn mpe-btn-ghost">
              {c.cta}
            </Link>
          </div>
          <Next>{COUPLES.next}</Next>
        </div>
      </div>
      <Sheet
        stats={[
          { k: "Price", v: `From ${OFFERS.couple.from}, ${OFFERS.couple.length}` },
          { k: "Party", v: "The two of you and the two of us" },
          { k: "Where", v: "Anywhere on Earth" },
        ]}
      />
    </Waypoint>
  );
}

function Crewmate() {
  const c = characterById("crew");
  return (
    <Waypoint id="crew" n={numeral("crew")} color={c.accent} side="right" width={960} label={c.name} className="ww-stop">
      <div className="ww-split is-turned">
        <Plate src={c.image} srcSet={srcSet(c)} sizes="(min-width: 960px) 420px, 88vw" width={1100} height={600} alt={c.imageAlt} position="42% 50%" />
        <div className="ww-words">
          <Eyebrow>Open roles</Eyebrow>
          <MeAs c={c} />
          <p className="ww-calling">Build with me, in any of my games.</p>
          <div className="jr-body">
            <p>
              Builders, growers, stewards, finance minds and game designers: tell me what you love creating and
              which game is calling you. Each role has a clear purpose and real powers.
            </p>
          </div>
        </div>
      </div>
      <ul className="ww-games">
        <li>
          <p className="ww-label">Dominicalito, Costa Rica</p>
          <h3 className="jr-h3">Amora</h3>
          <p>A regenerative village we're building by the Pacific, organized as one infinite game. Most of my days go here.</p>
          <Ext href="https://amora.regencivics.earth/roles">See Amora's open roles</Ext>
          <p className="ww-piece-note">The board asks your name and email first.</p>
        </li>
        <li>
          <p className="ww-label">Cascadia, from Ashland, Oregon</p>
          <h3 className="jr-h3">The ReGen Ship</h3>
          <p>
            A 40-foot solar land yacht that carries seeds, spring water and compost to heal land wherever she rolls. She's built for a
            couple, with room for four aboard.
          </p>
          <Ext href="https://regencivics.earth/ship">Board the ship</Ext>
        </li>
      </ul>
      <div className="jr-actions">
        <Link href="/roles" className="mpe-btn mpe-btn-gold">
          Explore open roles
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
        <Link href="/contact?path=crew" className="mpe-btn mpe-btn-ghost">
          Tell me what you'd bring
        </Link>
      </div>
    </Waypoint>
  );
}

function Wildcard() {
  const c = characterById("wildcard");
  return (
    <Waypoint id="wildcard" n={numeral("wildcard")} color={c.accent} side="left" width={820} label={c.name} className="ww-stop ww-wild">
      <span className="ww-wild-window">
        <img src={smallImage(c)} alt={c.imageAlt} width={560} height={305} loading="lazy" decoding="async" />
      </span>
      <div className="ww-words">
        <Eyebrow>Open door</Eyebrow>
        <MeAs c={c} />
        <p className="ww-calling">A version of me we haven't met yet.</p>
        <div className="jr-body">
          <p>
            Partnerships, media, a collaboration, or a wild idea that doesn't fit a box. Bring it, and we'll find the version of me it
            needs.
          </p>
        </div>
        <div className="jr-actions">
          <Link href="/contact?path=wildcard" className="mpe-btn mpe-btn-gold">
            {c.cta}
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </Waypoint>
  );
}

/* `sheet`: what the page a founder prints says in its place, where the village is the only game */
const STEPS: Array<{ t: string; sheet?: string; d: string }> = [
  {
    t: "Pick a character",
    sheet: "Write to me",
    d: "Tell me about your vision, your people and where you're stuck, by voice or in writing. It shows us both whether we're a fit.",
  },
  {
    t: "We talk",
    d: "If it feels aligned, I'll set up a call. It's free, and you'll walk away clearer about your next move either way.",
  },
  {
    t: "Your plan",
    d: "From that call I write you a plan with clear deliverables, a timeline and the investment. You read it before you decide.",
  },
  {
    t: "We play",
    d: "We work closely, week by week, and you get my full attention in every session.",
  },
];

function HowItBegins() {
  return (
    <section className="ex-card ex-stop ex-center ww-stop ww-begin" style={{ ["--ex-w" as string]: "1140px" }} aria-labelledby="begins-title">
      <Eyebrow>How a game with me begins</Eyebrow>
      <h2 id="begins-title" className="mpe-display jr-h2">
        Four moves to the <span className="mpe-gold-text">first session.</span>
      </h2>
      <ol className="ww-steps">
        {STEPS.map((s, i) => (
          <li key={s.t}>
            <span className="ww-step-n" aria-hidden="true">
              {i + 1}
            </span>
            <h3 className="jr-h3">
              <span className={s.sheet && "ww-not-sheet"}>{s.t}</span>
              {s.sheet && <span className="ww-sheet-only">{s.sheet}</span>}
            </h3>
            <p>{s.d}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* the ones marked `other` aren't about a village, so they stay off the sheet a founder prints. `sheet` is the answer
   as that page gives it: the same words, without the coaching */
const FAQ: Array<{ q: string; a: string; sheet?: string; other?: boolean }> = [
  {
    q: "How much time does it take on my end?",
    a: "For a village game, plan on 2 to 3 hours a week for our meetings and your review. For coaching, a weekly 60 to 90 minute session plus daily practice. Both need you in it. We build this side by side.",
    sheet: "Plan on 2 to 3 hours a week for our meetings and your review. It needs you in it. We build this side by side.",
  },
  {
    q: "Will you come to our land?",
    a: "When the project calls for it, yes. Village design and coaching happen remotely, with in-person visits when they're needed. For a village game, the village covers my travel on top of the price. Through SEEDS and Hypha I've worked with people across dozens of countries, and time zones have never stopped us.",
    sheet: "When the project calls for it, yes. Village design happens remotely, with in-person visits when they're needed. Your village covers my travel on top of the price. Through SEEDS and Hypha I've worked with people across dozens of countries, and time zones have never stopped us.",
  },
  {
    q: "When do I know the whole price, and how do I pay it?",
    a: "After our free call. I write you a plan with clear deliverables, a timeline and the investment, and you read it before you decide anything. A village game is paid every month.",
  },
  {
    q: "What do you design, and what don't you?",
    a: "I design your village's game in concert with your culture and your people. My focus is the superstructure and the social structure: the money, the decisions, the roles, and how the land is held. I don't do the master planning of the village itself, its infrastructure. A couple's own home land is different: that I do design, with them.",
    sheet: "I design your village's game in concert with your culture and your people. My focus is the superstructure and the social structure: the money, the decisions, the roles, and how the land is held. I don't do the master planning of the village itself, its infrastructure.",
  },
  {
    q: "Your tools are free. What do I pay for?",
    a: "For my time. Village OS is free, and you pay for me to set it up with you and stand in as your COO. Space of Love is free too, and couples pay for Maggie's time and mine.",
    sheet: "For my time. Village OS is free, and you pay for me to set it up with you and stand in as your COO.",
  },
  {
    q: "Who takes care of the legal side?",
    a: "I'm a designer, not a lawyer. I design the structure with you, and a lawyer where your land is reviews it and files it.",
  },
  {
    q: "How soon can we start?",
    a: "I play with only a few clients at a time. I'll answer your message within a few business days, and most engagements begin 2 to 4 weeks after our first call.",
  },
  {
    q: "Can I start with something smaller?",
    a: "The minimums are there because a village's game and a body's reset both need time to take root. A 2-week sprint would shortchange us both. If you want a smaller first step, bring me to your stage for a talk or a workshop.",
    sheet: "The minimum is there because a village's game needs time to take root. A 2-week sprint would shortchange us both. If you want a smaller first step, bring me to your stage for a talk or a workshop.",
  },
  {
    q: "What makes your approach different?",
    a: "I've built what I teach. SEEDS, Hypha and The Heart Collaborative are real systems used by real people in real communities, and right now I'm building the Amora Game in Costa Rica. I bring a decade of hands-on experience designing regenerative economies, with the scars and lessons to match.",
  },
  {
    q: "What if I'm not sure which character I need?",
    a: "Pick the Wildcard and tell me what's on your mind. The first conversation is free and carries no obligation. We'll work out which version of me fits, or whether it's something new.",
    other: true,
  },
];

function Questions() {
  // the first answer stands open where there's room for it
  const [roomy] = useState(() => window.matchMedia("(min-width: 860px)").matches);
  return (
    <section className="ex-card ex-stop ex-left ex-off ww-stop ww-questions" style={{ ["--ex-w" as string]: "900px" }} aria-labelledby="faq-title">
      <Eyebrow>Field questions</Eyebrow>
      <h2 id="faq-title" className="mpe-display jr-h2">
        What people ask me first.
      </h2>
      <div className="ww-faq">
        {FAQ.map((f, i) => (
          <details key={f.q} open={roomy && i === 0} className={f.other ? "is-other" : undefined}>
            <summary>
              <span>{f.q}</span>
              <span className="ww-plus" aria-hidden="true" />
            </summary>
            <p className={f.sheet && "ww-not-sheet"}>{f.a}</p>
            {f.sheet && <p className="ww-sheet-only">{f.sheet}</p>}
          </details>
        ))}
      </div>
    </section>
  );
}

function Choose() {
  return (
    <section className="ex-card ex-stop ex-center ww-stop ww-choose" style={{ ["--ex-w" as string]: "1140px" }} aria-labelledby="choose-title">
      <span className="ww-end-pin" data-pin="center" aria-hidden="true" />
      <Eyebrow>The end of the trail is yours</Eyebrow>
      <h2 id="choose-title" className="mpe-display jr-h2">
        Choose the character you want <span className="mpe-gold-text">me to be.</span>
      </h2>
      <p className="ww-choose-line">
        Pick a card and talk it out with me by voice, or write if you'd rather. Best done outside, looking at something beautiful. I
        answer within a few business days.
      </p>
      <div className="ww-hand">
        <ul className="ww-deck">
          {characters.map((c, i) => (
            <li key={c.id} style={{ ["--i" as string]: i - (characters.length - 1) / 2, ["--c" as string]: c.accent, ["--face" as string]: FACE[c.id] }}>
              <Link href={`/contact?path=${c.id}`}>
                <span className="ww-deck-art">
                  <img src={smallImage(c)} alt="" width={560} height={305} loading="lazy" decoding="async" />
                </span>
                <span className="ww-deck-words">
                  <span className="ww-deck-as" aria-hidden="true">
                    {asWho(c)}
                  </span>
                  <span className="ww-deck-name">{c.name}</span>
                  <span className="ww-deck-tag">
                    <Tag c={c} />
                  </span>
                </span>
                <ArrowRight className="ww-deck-go" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className="jr-actions">
        <Link href="/contact" className="mpe-btn mpe-btn-gold">
          Write to me
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

export default function WorkWithMe() {
  const page = useRef<HTMLDivElement>(null);
  // on paper every answer shows: open them all for the printer, then put back the ones you'd left closed
  useEffect(() => {
    let closed: HTMLDetailsElement[] = [];
    const before = () => {
      // and the pictures you haven't walked to yet, for a browser that waits for them
      for (const img of page.current?.querySelectorAll<HTMLImageElement>('img[loading="lazy"]') ?? []) img.loading = "eager";
      // added to the list, never in place of it: a browser may say "before" twice
      for (const d of page.current?.querySelectorAll<HTMLDetailsElement>("details:not([open])") ?? []) {
        d.open = true;
        closed.push(d);
      }
    };
    const after = () => {
      for (const d of closed) d.open = false;
      closed = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
      delete document.documentElement.dataset.wwPrint;
    };
  }, []);
  return (
    <JournalPage className="ww">
      <TrailIndex stops={STOPS} label="The six characters" />
      <div ref={page}>
        <TrailMap>
          <Hero />
          <Storyteller />
          <VillageGame />
          <Clearing />
          <Guide />
          <WeddingGardeners />
          <Crewmate />
          <Wildcard />
          <HowItBegins />
          <Questions />
          <Choose />
        </TrailMap>
      </div>
      <p className="ww-paper-only">Write to me at multiplayer.earth/contact, or email rieki@pm.me.</p>
    </JournalPage>
  );
}
