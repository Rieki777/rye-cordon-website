/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /games/wedding: the public door of the wedding rite. Rye speaks in the
 * first person, the page is open to everyone and to search engines, and
 * nothing here needs a wedding to exist. Two ways in: begin a wedding, or
 * walk through the sample. Its seven steps are a year, so they are drawn as
 * one: a wreath that goes from blossom to snow and back to the dawn it began
 * under, with a small sun that walks around it as you read. Every word comes
 * from DOOR in copy.ts. The door is one part of Space of Love now, and links
 * back to /space.
 */

import { Link } from "wouter";
import { ArrowRight, ChevronDown } from "lucide-react";
import { DOOR, PRIVACY_NOTE, SPACE } from "@shared/wedding/copy";
import "@/styles/journal.css";
import "@/styles/wedding.css";

/* ---------------- the wreath of a year ---------------- */

const R = 168;
const TAU = Math.PI * 2;
/** a small steady randomness, so the wreath is the same on every visit */
const wobble = (i: number) => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Two greens or golds for each season, from the forest's own colours. */
const SEASONS: [string, string, string][] = [
  ["#a9c37c", "#8fa86a", "#c2d59a"],
  ["#4f7a3a", "#2f5236", "#6f9a4c"],
  ["#d9a441", "#b9822f", "#e8c06a"],
  ["#5f7f78", "#2c6464", "#a9bdb6"],
];

/** The point on the ring at `t` of the way round, clockwise from the top. */
const ring = (t: number, r = R) => ({ x: Math.sin(t * TAU) * r, y: -Math.cos(t * TAU) * r });
const f = (n: number) => n.toFixed(1);

const LEAVES = Array.from({ length: 132 }, (_, i) => {
  const t = i / 132;
  // a season runs into the next: near its end some leaves have already turned
  const s = Math.floor((t * 4 + (wobble(i) - 0.5) * 0.5 + 4) % 4);
  const side = i % 2 ? 1 : -1;
  const p = ring(t, R + side * (2 + wobble(i + 400) * 9));
  const turn = t * 360 + side * (34 + wobble(i + 90) * 40) + (side < 0 ? 180 : 0) - 90;
  return { p, turn, size: 0.82 + wobble(i + 7) * 0.62, color: SEASONS[s][Math.floor(wobble(i + 33) * 3)], season: s, t };
});

function Wreath() {
  const vine = Array.from({ length: 181 }, (_, i) => ring(i / 180, R + Math.sin((i / 180) * TAU * 11) * 3));
  return (
    <svg className="sd-wreath-ring" viewBox="-212 -212 424 424" aria-hidden="true" focusable="false">
      <path d={`M${vine.map((p) => `${f(p.x)} ${f(p.y)}`).join("L")}`} fill="none" stroke="#7a5230" strokeWidth="3" strokeLinejoin="round" />
      {LEAVES.map(({ p, turn, size, color }, i) => (
        <path key={i} d="M0 0C4-9 14-13 25-9C20 2 9 6 0 0Z" transform={`translate(${f(p.x)} ${f(p.y)}) rotate(${f(turn)}) scale(${size.toFixed(2)})`} fill={color} fillOpacity=".92" />
      ))}
      {/* blossom in the spring, fruit from midsummer into fall, snow in the winter */}
      {LEAVES.filter((l, i) => i % 3 === 0).map(({ p, season, t }, i) =>
        season === 0 ? (
          <g key={i} transform={`translate(${f(p.x)} ${f(p.y)}) rotate(${i * 40})`}>
            {[0, 72, 144, 216, 288].map((a) => (
              <circle key={a} cx={f(Math.cos((a * Math.PI) / 180) * 4)} cy={f(Math.sin((a * Math.PI) / 180) * 4)} r="3.3" fill="#fdf3f1" stroke="#dcaeb4" strokeWidth=".6" />
            ))}
            <circle r="2" fill="#e8b04a" />
          </g>
        ) : season === 1 && t > 0.36 ? (
          <circle key={i} cx={f(p.x)} cy={f(p.y)} r="4.4" fill="#e8b04a" stroke="#b8741a" strokeWidth=".8" />
        ) : season === 3 ? (
          <circle key={i} cx={f(p.x)} cy={f(p.y)} r={2.4 + (i % 3) * 0.8} fill="#fffdf6" stroke="#a9bdb6" strokeWidth=".7" />
        ) : null,
      )}
      {DOOR.steps.map((s, i) => {
        const p = ring((i + 1) / DOOR.steps.length);
        return (
          <g key={s.title} transform={`translate(${f(p.x)} ${f(p.y)})`}>
            {i === DOOR.steps.length - 1 ? <circle r="28" fill="#f6d27e" fillOpacity=".75" /> : null}
            <circle r="18" fill="#fffdf6" stroke="#24261d" strokeWidth="1.5" />
            <text y="7" textAnchor="middle" fontFamily="Newsreader, serif" fontSize="21" fontWeight="500" fill="#24261d">
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** The dawn: the top of the golden painting. */
function Dawn({ alt, eager = false }: { alt: string; eager?: boolean }) {
  return (
    <picture>
      {eager ? (
        <>
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.avif" type="image/avif" />
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.webp" type="image/webp" />
        </>
      ) : null}
      <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
      <img src="/images/paintings/golden-mobile.webp" alt={alt} width={720} height={2747} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />
    </picture>
  );
}

function Ways({ className = "" }: { className?: string }) {
  return (
    <div className={`sd-actions ${className}`}>
      <Link href="/w/new" className="mpe-btn mpe-btn-gold">
        {DOOR.begin}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <Link href="/games/wedding/sample" className="mpe-btn mpe-btn-ghost">
        {DOOR.sample}
      </Link>
    </div>
  );
}

const lastWord = (s: string) => s.slice(s.lastIndexOf(" ") + 1);
const firstWords = (s: string) => s.slice(0, s.lastIndexOf(" "));

export default function Door() {
  return (
    <div className="mpe wr wr-door sd sd-rite">
      <div className="sd-dawn">
        <Dawn alt={DOOR.paintingAlt} eager />
      </div>

      <div className="ex-wrap sd-page">
        <header className="sd-open is-alone">
          <div className="ex-card sd-title">
            <span className="jr-tape" aria-hidden="true" />
            <p className="jr-eyebrow">
              <Link href="/space" className="sd-up">
                {DOOR.eyebrow}
              </Link>
            </p>
            <h1 className="mpe-display sd-h1">
              {firstWords(DOOR.title)} <span className="mpe-gold-text">{lastWord(DOOR.title)}</span>
            </h1>
            <p className="sd-text">{DOOR.lead}</p>
            <Ways />
          </div>
        </header>

        <section aria-labelledby="door-steps" className="sd-part sd-year">
          <div className="sd-wreath">
            <Wreath />
            <div className="sd-wreath-dawn">
              <Dawn alt="" />
            </div>
            <span className="sd-wreath-sun" aria-hidden="true">
              <svg viewBox="0 0 40 40" width="40" height="40">
                <path d="M20 2v6M20 32v6M2 20h6M32 20h6M7.3 7.3l4.2 4.2M28.5 28.5l4.2 4.2M32.7 7.3l-4.2 4.2M11.5 28.5l-4.2 4.2" stroke="#b8741a" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="20" cy="20" r="9" fill="#e8b04a" stroke="#24261d" strokeWidth="1.5" />
              </svg>
            </span>
          </div>
          <div className="sd-year-words">
            <h2 id="door-steps" className="mpe-display jr-h2">
              {DOOR.stepsTitle.charAt(0).toUpperCase() + DOOR.stepsTitle.slice(1)}
            </h2>
            <ol className="sd-steps">
              {DOOR.steps.map((s, i) => (
                <li key={s.title}>
                  <span className="sd-n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="jr-h3">{s.title}</h3>
                    <p>{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <p className="sd-back">
          <span>{SPACE.withUs.title}</span>
          <Link href={SPACE.withUs.href} className="mpe-link mpe-link-solo">
            {SPACE.withUs.link}
          </Link>
          <span>{SPACE.withUs.text}</span>
        </p>

        <section aria-labelledby="door-source" className="sd-part sd-source">
          <h2 id="door-source" className="mpe-display jr-h2">
            Where this comes from
          </h2>
          <div className="fj-prose">
            {DOOR.source.map((p, i) => (
              <p key={p.slice(0, 24)} className={i === 0 ? "has-cap" : undefined}>
                {p}
              </p>
            ))}
          </div>
          <p className="sd-links">
            <Link href="/anastasia" className="mpe-link mpe-link-solo">
              {DOOR.anastasia}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </p>
          <p className="sd-credit">{DOOR.credit}</p>
        </section>

        <section aria-labelledby="door-private" className="ex-card sd-private">
          <h2 id="door-private" className="jr-h3">
            Who can see it
          </h2>
          <p>{DOOR.privacy}</p>
          <details className="wr-fold">
            <summary>
              {DOOR.privacyMore}
              <ChevronDown aria-hidden="true" />
            </summary>
            {PRIVACY_NOTE.map((p) => (
              <p key={p.slice(0, 24)}>{p}</p>
            ))}
          </details>
          <Ways className="sd-again" />
          <p className="sd-links">
            <Link href="/space" className="mpe-link mpe-link-solo">
              Back to Space of Love
            </Link>
          </p>
        </section>
      </div>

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
