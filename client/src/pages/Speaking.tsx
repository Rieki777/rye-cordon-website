/*
 * Speaking: the stage. The talk to watch, what I speak about as a printed
 * program, the formats as tickets, the kit for organizers, and one way to
 * book. Rye's voice. No em-dashes.
 */

import { useState } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, ChevronDown } from "lucide-react";
import { Clearing, Film, JournalCard, JournalHead, JournalPage, Polaroid, Ticks } from "@/components/journal/Journal";
import FeaturedCourse from "@/components/FeaturedCourse";
import SpeakerKit from "@/components/speaking/SpeakerKit";
import { BOOKING_EMAIL, BOOKING_PATH, FORMATS, STAGE_TALK, TALKS, type Talk } from "@/components/speaking/speakerData";
import "@/styles/stage.css";

const EVERY_TIME = [
  "A talk shaped for your people and your theme",
  "A call beforehand, so I know who's in the room",
  "My slides and supporting materials",
  "Questions afterward, or a workshop if you want one",
  "I'll share your event with my network",
  "Recording rights we agree on together",
];

/** the booking form opens with the talk, or the kind of session, already written in */
const bookWith = (note: string) => `${BOOKING_PATH}&note=${encodeURIComponent(note)}`;
const bookTalk = (title: string) => bookWith(`I'd love your talk "${title}".`);
const bookAs = (format: string) => bookWith(`Kind of session: ${format}.`);

/**
 * One line of the program. On a phone the signature talks lie open and the
 * others fold to their title and what they're about, so the whole program can
 * be read in a few screens. A link to a talk finds it open.
 */
function ProgramLine({ talk, n }: { talk: Talk; n: number }) {
  const [open, setOpen] = useState(() => !!talk.signature || window.location.hash === `#${talk.id}`);
  return (
    <li id={talk.id} className={open ? undefined : "is-folded"}>
      <span className="st-n" aria-hidden="true">
        {n}
      </span>
      <div className="st-talk-head">
        <h3 className="jr-h3">{talk.title}</h3>
        <p className="st-sub">{talk.subtitle}</p>
        {talk.signature && <span className="st-stamp">Signature talk</span>}
      </div>
      <div className="st-talk-body">
        {!talk.signature && (
          <button
            type="button"
            className="mpe-link st-unfold"
            aria-label={`What it covers: ${talk.title}`}
            aria-expanded={open}
            aria-controls={`${talk.id}-about`}
            onClick={() => setOpen(!open)}
          >
            What it covers
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
        <p id={`${talk.id}-about`}>{talk.description}</p>
        <Link href={bookTalk(talk.title)} className="mpe-link mpe-link-solo" aria-label={`Book this talk: ${talk.title}`}>
          Book this talk
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}

/** A ticket to pick up: it opens the booking form at its kind of session. */
function Ticket({ name, time, line }: { name: string; time: string; line: string }) {
  // the arrow stays with the last word
  const cut = name.lastIndexOf(" ") + 1;
  return (
    <li>
      <Link href={bookAs(name)} className="st-ticket">
        <span className="st-ticket-time">{time}</span>
        <h3 className="jr-h3">
          {name.slice(0, cut)}
          <span className="whitespace-nowrap">
            {name.slice(cut)}
            <ArrowRight className="st-ticket-go" aria-hidden="true" />
          </span>
        </h3>
        <p>{line}</p>
      </Link>
    </li>
  );
}

export default function Speaking() {
  // the film is this page's proof: a wide screen gets YouTube's full-size still, a phone the one that fits it, at a third of the weight
  const [still] = useState<"max" | "sd">(() => (window.matchMedia("(min-width: 860px)").matches ? "max" : "sd"));
  return (
    <JournalPage className="st">
      <JournalHead
        className="st-head"
        eyebrow="Speaking · Rye Cordon"
        title={
          <>
            Bring me to <span className="mpe-gold-text">your stage.</span>
          </>
        }
        lede="I speak about governance, coordination, and how to design infinite Games for whatever beautiful thing you're trying to coordinate humans to do."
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
            srcSet="/images/rye-speaking-sm.webp 720w, /images/rye-speaking-1080.webp 1080w, /images/rye-speaking.webp 1440w"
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

      <JournalCard id="talk" side="left" width={900} eyebrow={`On stage · ${STAGE_TALK.place}`} title={STAGE_TALK.title}>
        <div className="st-film">
          <Film id={STAGE_TALK.youtubeId} title={`Rye Cordon: ${STAGE_TALK.title}`} still={still} silent />
          <p className="jr-hand st-film-note">a good place to start</p>
          <p className="st-film-meta">{STAGE_TALK.about}</p>
        </div>
      </JournalCard>

      <JournalCard
        id="talks"
        width={1080}
        eyebrow="The program"
        title="What I speak about"
        intro={<p>All of it comes from a decade of building real systems with real communities across our Earth.</p>}
      >
        <ol className="st-talks">
          {TALKS.map((talk, i) => (
            <ProgramLine key={talk.id} talk={talk} n={i + 1} />
          ))}
        </ol>
      </JournalCard>

      <JournalCard
        id="course"
        side="right"
        width={980}
        eyebrow="Teaching · with DAO Universe, November 2026"
        title="See how I teach"
        intro={<p>My intro course on DAO design and tokenomics, in three parts. This is what a workshop with me sounds like.</p>}
      >
        <FeaturedCourse compact />
      </JournalCard>

      <Clearing />

      <JournalCard id="formats" width={1160} eyebrow="Formats" title="Pick your ticket">
        <ul className="st-tickets">
          {FORMATS.map((f) => (
            <Ticket key={f.name} name={f.name} time={f.time} line={f.line} />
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
          I'll tell you if I can be there. A rough date is fine, and so is a rough budget. I read every request myself and
          write back within a few business days. If you'd like me on a screen, put "online" in the city box.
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
