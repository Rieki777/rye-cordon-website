/*
 * For couples: the land and the wedding, designed with Rye Cordon and Maggie
 * Rose Alchemy. Every word lives in data/couples.ts, shared with the plain page
 * the server writes. "We" is the two of them. Styles: styles/couples.css.
 */

import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { Clearing, Eyebrow, JournalCard, JournalHead, JournalPage, Plate, Polaroid } from "@/components/journal/Journal";
import { characterById } from "@/components/quest/questData";
import { PriceTag, srcSet } from "@/components/work/bits";
import { COUPLES as T } from "@/data/couples";
import "@/styles/work.css";
import "@/styles/couples.css";

const WRITE = "/contact?path=couple";
const c = characterById("couple");

function WriteToUs() {
  return (
    <Link href={WRITE} className="mpe-btn mpe-btn-gold">
      {T.ask}
      <ArrowRight className="w-4 h-4" aria-hidden="true" />
    </Link>
  );
}

export default function Couples() {
  return (
    <JournalPage className="cp">
      <JournalHead
        eyebrow={T.eyebrow}
        title={
          <>
            {T.title[0]} <span className="mpe-gold-text">{T.title[1]}</span>
          </>
        }
        lede={T.lede}
        actions={
          <>
            <WriteToUs />
            <Link href="/games/wedding/sample" className="mpe-btn mpe-btn-ghost">
              {T.sample}
            </Link>
          </>
        }
        art={
          <div className="cp-art">
            <Plate src={c.image} srcSet={srcSet(c)} sizes="(min-width: 960px) 520px, 92vw" width={1100} height={600} alt={c.imageAlt} eager />
            <Polaroid src={T.photo.src} srcSet={`${T.photo.sm} 560w, ${T.photo.src} 1000w`} sizes="(min-width: 960px) 300px, 220px" width={1000} height={750} tilt={-3} eager alt={T.photo.alt} caption={T.photo.caption} />
          </div>
        }
      >
        <p>{T.hello}</p>
        <p className="cp-source">{T.source}</p>
      </JournalHead>

      <JournalCard width={1040} side="right" title={T.getTitle}>
        <ol className="cp-get">
          {T.get.map((g) => (
            <li key={g.title}>
              <h3 className="jr-h3">{g.title}</h3>
              <p>{g.text}</p>
            </li>
          ))}
        </ol>
      </JournalCard>

      <Clearing />

      <JournalCard width={980} side="left" title={T.stepsTitle} intro={<p>{T.stepsLead}</p>}>
        <ol className="cp-steps">
          {T.steps.map((s) => (
            <li key={s.title}>
              <h3 className="jr-h3">{s.title}</h3>
              <dl>
                <div>
                  <dt>{T.sides[0]}</dt>
                  <dd>{s.rye}</dd>
                </div>
                <div className="is-maggie">
                  <dt>{T.sides[1]}</dt>
                  <dd>{s.maggie}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ol>
        <ul className="cp-who">
          {T.who.map((w) => (
            <li key={w.name}>
              <h3 className="jr-h3">{w.name}</h3>
              <p>{w.text}</p>
            </li>
          ))}
        </ul>
        <p className="cp-clergy">{T.clergy}</p>
      </JournalCard>

      <JournalCard width={900} side="right" className="cp-price">
        <PriceTag price={T.offer.price} line="custom for each couple" />
        <div>
          <h2 className="mpe-display jr-h2">{T.priceTitle}</h2>
          <div className="jr-body">
            <p>{T.priceText}</p>
            <p>{T.free}</p>
          </div>
          <div className="jr-actions">
            <WriteToUs />
          </div>
          <p className="ww-next">{T.next}</p>
        </div>
      </JournalCard>

      <Clearing />

      <JournalCard width={860} side="left" title={T.faqTitle}>
        {/* the folded questions as Work with me draws them */}
        <div className="ww">
          <div className="ww-faq">
            {T.faq.map((f) => (
              <details key={f.q}>
                <summary>
                  <span>{f.q}</span>
                  <span className="ww-plus" aria-hidden="true" />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </JournalCard>

      <JournalCard width={680} className="cp-end">
        <Eyebrow>{T.eyebrow}</Eyebrow>
        <h2 className="mpe-display jr-h2">
          {T.endTitle[0]} <span className="mpe-gold-text">{T.endTitle[1]}</span>
        </h2>
        <div className="jr-body">
          <p>{T.endText}</p>
        </div>
        <div className="jr-actions">
          <WriteToUs />
          <Link href="/space" className="mpe-btn mpe-btn-ghost">
            {T.app}
          </Link>
        </div>
      </JournalCard>
    </JournalPage>
  );
}
