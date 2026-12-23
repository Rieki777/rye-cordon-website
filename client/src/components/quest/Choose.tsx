/*
 * The front of /contact: who you're writing to, in one short card, and the
 * five characters. On a phone they are rows you can press anywhere; on a wide
 * screen, large cards. Both are one link each, so they open in a new tab too.
 * Rye's voice. No em-dashes.
 */

import { Link } from "wouter";
import { ArrowRight, ArrowUpRight, Sun } from "lucide-react";
import { Clearing, JournalCard, JournalHead, Polaroid } from "@/components/journal/Journal";
import VoiceButton from "@/components/voice/VoiceButton";
import { useVoices } from "@/components/voice/useVoices";
import { characters, smallImage, type Character, type PathId } from "./questData";
import { Price } from "./bits";
import { EMAIL_ME } from "./send";

const HERE = "/contact";

function Card({ c, onPick, voice }: { c: Character; onPick: (id: PathId) => void; voice?: ReturnType<typeof useVoices>[string] }) {
  // a wide card has the blurb and both tags; a phone's row has one line: the price where I name one, or what it covers
  const [first, second] = c.tags;
  const more = c.offer ? first : second;
  return (
    <li id={`me-${c.id}`} className={`ct-char${c.featured ? " is-wide" : ""}`} style={{ ["--c" as string]: c.accent }}>
      <div className="ct-pic">
        <img
          src={c.image}
          srcSet={`${smallImage(c)} 560w, ${c.image} 1100w`}
          sizes={c.featured ? "(min-width: 768px) 680px, 96px" : "(min-width: 768px) 600px, 96px"}
          alt={c.imageAlt}
          width={1100}
          height={600}
          loading="lazy"
          decoding="async"
        />
      </div>
      <div className="ct-char-words">
        <h3>
          <span className="mpe-hand ct-meas">me as</span>
          <span className="mpe-display ct-name">{c.name}</span>
        </h3>
        <p className="ct-blurb">{c.blurb}</p>
        <Link href={`${HERE}?path=${c.id}`} state={{ from: HERE }} onClick={() => onPick(c.id)} className="ct-go">
          {c.cta}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
        <p className="ct-tag">
          {c.offer ? (
            <span>
              <Price offer={c.offer} />
            </span>
          ) : (
            <span className="ct-tag-more">{first}</span>
          )}
          {more && <span className="ct-tag-more is-boxed">{more}</span>}
          {c.row && <span className="ct-row">{c.row}</span>}
        </p>
        {c.links && (
          <ul className="ct-links">
            {c.links.map((l) => (
              <li key={l.href}>
                {l.href.startsWith("http") ? (
                  <a href={l.href} target="_blank" rel="noopener noreferrer" className="mpe-link">
                    {l.label}
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                ) : (
                  <Link href={l.href} className="mpe-link">
                    {l.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {voice && <VoiceButton voice={voice} name={c.name} className="ct-hear" />}
    </li>
  );
}

export default function Choose({ onPick }: { onPick: (id: PathId) => void }) {
  const voices = useVoices();
  return (
    <>
      <JournalHead
        className="ct-head"
        eyebrow="Start a conversation"
        title={
          <>
            <span className="ct-nowrap">Write to me,</span> <span className="mpe-gold-text">or talk.</span>
          </>
        }
        lede="Pick what it's about and I'll ask you a few questions. Type, or talk to me like a friend. I listen to every voice note myself."
        art={
          <Polaroid
            src="/images/rye-profile.webp"
            width={576}
            height={576}
            sizes="(min-width: 960px) 340px, 96px"
            eager
            tilt={2.5}
            alt="Rye smiling in front of big green leaves"
            caption="hi, I'm Rye"
          />
        }
      >
        <p className="ct-hello">
          Just want to say hello, or ask one thing? <a href={`mailto:${EMAIL_ME}`}>{EMAIL_ME}</a>
        </p>
      </JournalHead>

      <section className="ct-deck" aria-labelledby="ct-deck-title">
        <div className="ct-deck-head">
          <h2 id="ct-deck-title" className="mpe-display">
            Choose the character you want <em>me</em> to be.
          </h2>
        </div>
        <ul className="ct-chars">
          {characters.map((c) => (
            <Card key={c.id} c={c} onPick={onPick} voice={voices[c.id]} />
          ))}
        </ul>
      </section>

      <Clearing />

      <JournalCard side="left" width={680} className="ct-outside">
        <Sun className="ct-sun" aria-hidden="true" />
        <div>
          <h2 className="jr-h3">Best played outside</h2>
          <p>
            Take your phone somewhere beautiful, look at something alive, and just talk to me like a friend. Speak in Spanish, or any language you
            like. You can always type instead.
          </p>
        </div>
      </JournalCard>
    </>
  );
}
