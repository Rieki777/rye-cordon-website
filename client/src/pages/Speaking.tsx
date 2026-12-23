/*
 * Speaking: the stage. The talk to watch, what I speak about as a printed
 * program, the formats as tickets, the kit for organizers, and one way to
 * book. Rye's voice. No em-dashes.
 */

import { useEffect } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight } from "lucide-react";
import { Clearing, Film, JournalCard, JournalHead, JournalPage, Polaroid, Ticks } from "@/components/journal/Journal";
import SpeakerKit from "@/components/speaking/SpeakerKit";
import { BOOKING_EMAIL, BOOKING_PATH, TALKS } from "@/components/speaking/speakerData";
import "@/styles/stage.css";

const FORMATS = [
  { name: "Keynote", time: "30 to 60 min", line: "To open or close your main stage." },
  { name: "Workshop", time: "2 to 4 hours", line: "Your people design a piece of their own Game with me." },
  { name: "Panel", time: "45 to 90 min", line: "I'll bring real projects to the table, the failures too." },
  { name: "Podcast or interview", time: "30 to 90 min", line: "A long, honest conversation." },
  { name: "Multi-day intensive", time: "2 to 5 days", line: "A few days together, going deep." },
];

const EVERY_TIME = [
  "A talk shaped for your people and your theme",
  "A call beforehand, so I know who's in the room",
  "My slides and materials to keep",
  "Questions afterward, or a workshop if you want one",
  "I'll share your event with my network",
  "Recording rights we agree on together",
];

/** the booking form opens with the talk already written in */
const bookTalk = (title: string) => `${BOOKING_PATH}&note=${encodeURIComponent(`I'd love your talk "${title}".`)}`;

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
      knowsAbout: ["Cryptocurrency Design", "Regenerative Economics", "Decentralized Governance", "Village Economy Design", "Holistic Health", "Permaculture"],
      sameAs: ["https://www.linkedin.com/in/rieki-cordon777/"],
    },
    {
      "@type": "WebPage",
      name: "Speaking: Rye Cordon",
      description: "Book Rye (Rieki) Cordon to speak about cryptocurrency, regenerative economics, decentralized governance, village design, and holistic health.",
      url: "https://multiplayer.earth/speaking",
      mainEntity: { "@id": "https://multiplayer.earth/#rye-cordon" },
    },
  ],
};

export default function Speaking() {
  useEffect(() => {
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = "speaking-jsonld";
    script.textContent = JSON.stringify(jsonLd);
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  return (
    <JournalPage painting="golden" className="st">
      <JournalHead
        className="st-head"
        eyebrow="Speaking · Rye Cordon"
        title={
          <>
            Bring me to <span className="mpe-gold-text">your stage.</span>
          </>
        }
        lede="People leave seeing their own village, team or movement as a Game they can redesign, with a few moves they can make on Monday."
        actions={
          <>
            <Link href={BOOKING_PATH} className="mpe-btn mpe-btn-gold">
              Book me to speak
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <a href="#talk" className="mpe-btn mpe-btn-ghost">
              Watch the talk
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
            </a>
          </>
        }
        art={
          <Polaroid
            src="/images/rye-speaking.webp"
            srcSet="/images/rye-speaking-sm.webp 720w, /images/rye-speaking.webp 1440w"
            sizes="(min-width: 960px) 480px, 92vw"
            width={1440}
            height={966}
            eager
            tilt={1.4}
            alt="Rye on stage with a microphone, beside a slide that asks the room whether our dominant systems are meeting all their needs"
            caption="asking a room the question every game I design starts from"
          />
        }
      >
        <p className="st-kit-link">
          Already booked me?{" "}
          <a href="#speaker-kit" className="mpe-link">
            Get the speaker kit
          </a>
        </p>
      </JournalHead>

      <JournalCard id="talk" side="left" width={900} eyebrow="On stage · The Conscious Society, Ubud, Bali" title="Co-Creating a Global Renaissance">
        <div className="st-film">
          <Film id="XkWgO7bLJxA" title="Rye Cordon: Co-Creating a Global Renaissance" still="sd" silent />
          <p className="jr-hand st-film-note">a good place to start</p>
        </div>
      </JournalCard>

      <JournalCard
        id="talks"
        width={1080}
        eyebrow="The program"
        title="What I speak about"
        intro={
          <p>
            Governance, coordination, and how to design infinite Games for whatever beautiful thing you're trying to
            coordinate humans to do. All of it comes from a decade of building real systems with real communities across our
            Earth.
          </p>
        }
      >
        <ol className="st-talks">
          {TALKS.map((talk, i) => (
            <li key={talk.title}>
              <span className="st-n" aria-hidden="true">
                {i + 1}
              </span>
              <div className="st-talk-head">
                <h3 className="jr-h3">{talk.title}</h3>
                <p className="st-sub">{talk.subtitle}</p>
                {talk.signature && <span className="st-stamp">Signature talk</span>}
              </div>
              <div className="st-talk-body">
                <p>{talk.description}</p>
                <Link href={bookTalk(talk.title)} className="mpe-link mpe-link-solo">
                  Book this talk
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </li>
          ))}
        </ol>
      </JournalCard>

      <Clearing />

      <JournalCard id="formats" width={1160} eyebrow="Formats" title="Pick your ticket">
        <ul className="st-tickets">
          {FORMATS.map((f) => (
            <li key={f.name} className="st-ticket">
              <span className="st-ticket-time">{f.time}</span>
              <h3 className="jr-h3">{f.name}</h3>
              <p>{f.line}</p>
            </li>
          ))}
        </ul>
        <div className="st-every">
          <h3 className="jr-h3">Every time, you get</h3>
          <Ticks items={EVERY_TIME} />
        </div>
      </JournalCard>

      <SpeakerKit />

      <section className="st-close" aria-labelledby="st-close-title">
        <p className="jr-eyebrow">Dates and availability</p>
        <h2 id="st-close-title" className="mpe-display jr-h2">
          Tell me your <em>date and city.</em>
        </h2>
        <p className="st-close-line">
          I'll tell you if I can be there. I read every request myself and write back within a few business days. If you'd
          like me on a screen, put "online" in the city box.
        </p>
        <div className="jr-actions">
          <Link href={BOOKING_PATH} className="mpe-btn st-close-btn">
            Book me to speak
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <p>
            Press and interviews: <a href={`mailto:${BOOKING_EMAIL}`}>{BOOKING_EMAIL}</a>
          </p>
        </div>
        <p className="st-close-hi" aria-hidden="true">
          see you there
        </p>
        <figure className="st-close-face">
          <img src="/images/rye-portrait.webp" alt="" width={480} height={893} loading="lazy" decoding="async" />
        </figure>
      </section>
    </JournalPage>
  );
}
