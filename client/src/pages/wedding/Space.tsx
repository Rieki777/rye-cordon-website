/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space: the home of Space of Love, the app. Rye speaks in the first person,
 * the page is open to everyone and to search engines, and nothing here needs
 * a design to exist. It opens on the thing itself: the sample hectare, a
 * heart drawn from above, lying on the painted dawn beside one sentence and
 * two buttons. Then the designs this browser remembers, three ways in, what
 * a marriage holds, the library and the settlements, who can see a design,
 * and where it all began. The words come from SPACE in copy.ts; the books are
 * named from canon.ts, the one place their title is kept.
 */

import type { CSSProperties } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, ChevronDown } from "lucide-react";
import { Button, ButtonRow } from "@/components/wedding/kit";
import { BOOKS_CREDIT } from "@shared/wedding/canon";
import { LAND_COPY, SPACE } from "@shared/wedding/copy";
import { OnThisDevice } from "@/components/wedding/journey/OnThisDevice";
import SettlementOnSpace from "@/components/wedding/settlement/SpaceSection";
import "@/styles/journal.css";
import "@/styles/wedding.css";

const SAMPLE = "/games/wedding/sample";
const LAND = { src: "/images/space/sample-land.webp", srcSet: "/images/space/sample-land-sm.webp 640w, /images/space/sample-land.webp 1280w", width: 1280, height: 1012 };

/** The part of the sample land each way in shows, in the still's own pixels: the gate with its roses, the house by its garden, the stream along the living fence. */
const VIEWS: Record<(typeof SPACE.ways)[number]["id"], { x: number; y: number }> = {
  wedding: { x: 390, y: 742 },
  together: { x: 690, y: 430 },
  land: { x: 790, y: 235 },
};
const VIEW = { w: 480, h: 270 };

/** A window onto one part of the sample land. */
function View({ id }: { id: keyof typeof VIEWS }) {
  const { x, y } = VIEWS[id];
  const at: CSSProperties = {
    width: `${(LAND.width / VIEW.w) * 100}%`,
    left: `${(-x / VIEW.w) * 100}%`,
    top: `${(-y / VIEW.h) * 100}%`,
  };
  return (
    <span className="sd-view" aria-hidden="true">
      <img src={LAND.src} srcSet={LAND.srcSet} sizes="(min-width: 960px) 1010px, (min-width: 700px) 85vw, 250vw" width={LAND.width} height={LAND.height} alt="" loading="lazy" decoding="async" style={at} />
    </span>
  );
}

/** What a marriage holds, as four hearts one inside the other: two people, their land, the life on it, and God around it all. */
function FourHearts() {
  const heart = "M0 62C-74 8-68-54-30-54C-12-54 0-40 0-28C0-40 12-54 30-54C68-54 74 8 0 62Z";
  const n = (i: number, y: number) => (
    <g transform={`translate(0 ${y})`}>
      <circle r="11.5" fill="#fffdf6" stroke="#24261d" strokeWidth="1.5" />
      <text y="5" textAnchor="middle" fontFamily="Newsreader, serif" fontSize="15" fontWeight="500" fill="#24261d">
        {i}
      </text>
    </g>
  );
  return (
    <svg className="sd-hearts" viewBox="-200 -178 400 372" aria-hidden="true" focusable="false">
      <path d={heart} transform="scale(2.72)" fill="#fbeec2" stroke="#b8741a" strokeWidth=".55" strokeDasharray="1.6 1.4" />
      <path d={heart} transform="scale(2.05)" fill="#dbe8c4" stroke="#4f7a3a" strokeWidth=".7" />
      <path d={heart} transform="scale(1.4)" fill="#a9c78a" stroke="#2f5236" strokeWidth="1" />
      <path d={heart} transform="scale(.74)" fill="#fffdf6" stroke="#24261d" strokeWidth="2" />
      {/* the life there: leaves and blossoms between the land and the sky */}
      {[-62, -46, -28, -10, 190, 208, 226, 242].map((a, i) => (
        <g key={a} transform={`rotate(${a}) translate(${i % 2 ? 98 : 94} 0) rotate(${i % 2 ? 40 : -30})`}>
          <path d="M0 0C2-8 9-11 16-10C15-3 9 2 0 0Z" fill={i % 3 ? "#4f7a3a" : "#8fa86a"} />
          <path d="M0 0C-7-3-11-9-9-15C-3-13 1-7 0 0Z" fill={i % 3 ? "#8fa86a" : "#4f7a3a"} />
        </g>
      ))}
      {n(1, 8)}
      {n(2, 66)}
      {n(3, 107)}
      {n(4, 147)}
    </svg>
  );
}

export default function Space() {
  return (
    <div className="mpe wr wr-door sd">
      <div className="sd-dawn" aria-hidden="true">
        <picture>
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.avif" type="image/avif" />
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.webp" type="image/webp" />
          <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
          <img src="/images/paintings/golden-mobile.webp" alt="" width={720} height={2747} decoding="async" />
        </picture>
      </div>

      <div className="ex-wrap sd-page">
        <header className="sd-open">
          <div className="ex-card sd-title">
            <span className="jr-tape" aria-hidden="true" />
            <p className="jr-eyebrow">{SPACE.eyebrow}</p>
            <h1 className="mpe-display sd-h1">
              {SPACE.title.replace(" Love", "")} <span className="mpe-gold-text">Love</span>
            </h1>
            <p className="mpe-serif-italic sd-lead">{SPACE.lead}</p>
            <div className="sd-actions">
              <a href="#ways" className="mpe-btn mpe-btn-gold">
                {SPACE.begin}
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
              <Link href={SAMPLE} className="mpe-btn mpe-btn-ghost">
                {SPACE.sample}
              </Link>
            </div>
            <p className="sd-note">{SPACE.sampleNote}</p>
          </div>
          <figure className="jr-polaroid sd-land" style={{ ["--tilt" as string]: "1.4deg" } as CSSProperties}>
            <Link href={`${SAMPLE}/design`}>
              {/* sync: the land is this page's first picture, and must never stand as an empty print while it is decoded again */}
              <img {...LAND} sizes="(min-width: 960px) 620px, (min-width: 560px) and (max-height: 480px) 42vw, 92vw" alt={SPACE.landAlt} fetchPriority="high" decoding="sync" />
            </Link>
            <figcaption>{SPACE.landCaption}</figcaption>
          </figure>
        </header>

        {/* a couple coming back finds their own design before anything else */}
        <OnThisDevice className="sd-mine" />

        <section id="ways" aria-labelledby="space-ways" className="sd-part">
          <h2 id="space-ways" className="mpe-display jr-h2">
            {SPACE.waysTitle}
          </h2>
          <p className="sd-sub">{SPACE.waysLead}</p>
          <ul className="sd-ways">
            {SPACE.ways.map((w) => (
              <li key={w.id} className="sd-way">
                <View id={w.id} />
                <h3 className="jr-h3">
                  <Link href={w.href}>{w.title}</Link>
                </h3>
                <p>{w.text}</p>
                <span className="sd-go" aria-hidden="true">
                  {SPACE.begin}
                  <ArrowRight className="h-4 w-4" />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <p className="sd-back">
          <span>{SPACE.openAsk}</span>
          <Link href="/w" className="mpe-link mpe-link-solo">
            {SPACE.open}
          </Link>
          <span>{SPACE.openNote}</span>
        </p>

        <p className="sd-back">
          <span>{SPACE.withUs.title}</span>
          <Link href={SPACE.withUs.href} className="mpe-link mpe-link-solo">
            {SPACE.withUs.link}
          </Link>
          <span>{SPACE.withUs.text}</span>
        </p>

        <section aria-labelledby="space-marriage" className="sd-part sd-marriage">
          <FourHearts />
          <div>
            <h2 id="space-marriage" className="mpe-display jr-h2">
              {SPACE.marriageTitle}
            </h2>
            <p className="sd-sub">{SPACE.marriageLead}</p>
            <ol className="sd-holds">
              {SPACE.marriage.map((m, i) => (
                <li key={m.title}>
                  <span aria-hidden="true">{i + 1}</span>
                  <div>
                    <h3 className="jr-h3">{m.title}</h3>
                    <p>{m.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className="sd-pair">
          <section aria-labelledby="space-library">
            <h2 id="space-library">{SPACE.libraryTitle}</h2>
            <p>{SPACE.libraryText}</p>
            <ButtonRow>
              <Button href="/space/library" variant="outline">
                {SPACE.libraryLink}
              </Button>
            </ButtonRow>
          </section>
          {/* lane SETTLE: a settlement of many domains */}
          <SettlementOnSpace />
        </div>

        <div className="sd-part sd-facts">
          <section aria-labelledby="space-today">
            <h2 id="space-today" className="jr-h3">
              {SPACE.todayTitle}
            </h2>
            <ul className="sd-list">
              {SPACE.today.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {SPACE.coming.length > 0 ? (
              <>
                <h3 className="jr-h3 sd-coming">{SPACE.comingTitle}</h3>
                <ul className="sd-list">
                  {SPACE.coming.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <p>{SPACE.comingNote}</p>
              </>
            ) : null}
          </section>
          <section aria-labelledby="space-private">
            <h2 id="space-private" className="jr-h3">
              {SPACE.privacyTitle}
            </h2>
            <p>{SPACE.privacy}</p>
            <details className="wr-fold">
              <summary>
                {SPACE.privacyMore}
                <ChevronDown aria-hidden="true" />
              </summary>
              {LAND_COPY.privacy.map((p) => (
                <p key={p.slice(0, 24)}>{p}</p>
              ))}
            </details>
          </section>
        </div>

        <section aria-labelledby="space-began" className="ex-card sd-began">
          <h2 id="space-began" className="mpe-display jr-h2">
            {SPACE.began}
          </h2>
          <p>{SPACE.beganText}</p>
          <p>
            The books are <cite>{BOOKS_CREDIT.split(", by ")[0]}</cite>, by {BOOKS_CREDIT.split(", by ")[1]}.
          </p>
          <p className="sd-links">
            <Link href="/games/wedding" className="mpe-link mpe-link-solo">
              {SPACE.beganLink}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/anastasia" className="mpe-link mpe-link-solo">
              {SPACE.anastasia}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </p>
        </section>
      </div>

      {/* the page ends on the ground it began above: the river and its bridge, lower down the same painting */}
      <div className="sd-river" aria-hidden="true">
        <picture>
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.avif" type="image/avif" />
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.webp" type="image/webp" />
          <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
          <img src="/images/paintings/golden-mobile.webp" alt="" width={720} height={2747} loading="lazy" decoding="async" />
        </picture>
      </div>
    </div>
  );
}
