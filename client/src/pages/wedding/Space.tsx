/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space: the home of Space of Love, the app. Rye speaks in the first person,
 * the page is open to everyone and to search engines, and nothing here needs
 * a design to exist. In order: the name and what this is, the marriage it
 * holds (two people, the land, the life there, God), three ways in as large
 * cards, a way back into a design you have, a sample, and an honest list of
 * what is here today and what is coming. It uses the door's painting and the
 * same field-journal look. Every word comes from SPACE in copy.ts.
 */

import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { Button, ButtonRow, Eyebrow } from "@/components/wedding/kit";
import { SPACE } from "@shared/wedding/copy";
import { OnThisDevice } from "@/components/wedding/journey/OnThisDevice";
import SettlementOnSpace from "@/components/wedding/settlement/SpaceSection";
import "@/styles/wedding.css";

const card =
  "group block min-h-[44px] rounded-2xl border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] p-5 text-[var(--wr-ink)] no-underline transition-colors hover:border-[var(--wr-forest)] hover:bg-[var(--wr-sage)]";

export default function Space() {
  return (
    <div className="wr wr-door min-h-screen pt-24 md:pt-28">
      <div className="mx-auto w-full max-w-[44rem] px-4 pb-16">
        <picture>
          <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
          <img
            src="/images/paintings/golden-mobile.webp"
            alt="A painting of dawn over a city of light, with golden sky above gardens and trees"
            width={720}
            height={400}
            className="block h-52 w-full rounded-2xl border border-[var(--wr-line)] object-cover object-[50%_9%] sm:h-72 md:h-80 md:object-[50%_17%]"
          />
        </picture>

        <header className="mt-6">
          <Eyebrow>{SPACE.eyebrow}</Eyebrow>
          <h1 className="wr-title">{SPACE.title}</h1>
          <p className="wr-lead">{SPACE.lead}</p>
        </header>

        <section aria-labelledby="space-marriage" className="mt-10">
          <h2 id="space-marriage" className="m-0 text-[1.5rem] font-medium">
            {SPACE.marriageTitle}
          </h2>
          <p className="mt-2 text-[1.05rem] text-[var(--wr-soft)]">{SPACE.marriageLead}</p>
          <ol className="mt-4 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
            {SPACE.marriage.map((m, i) => (
              <li key={m.title} className="flex items-start gap-3 rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4">
                <span
                  aria-hidden
                  className="flex h-8 w-8 flex-none items-center justify-center rounded-full border-[1.5px] border-[var(--wr-forest)] text-[0.8rem] text-[var(--wr-forest)]"
                  style={{ fontFamily: "var(--wr-mono)" }}
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="m-0 text-[1.1rem] font-semibold leading-tight">{m.title}</h3>
                  <p className="mt-1 text-[0.98rem] text-[var(--wr-soft)]">{m.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="ways" aria-labelledby="space-ways" className="mt-12 scroll-mt-24">
          <h2 id="space-ways" className="m-0 text-[1.5rem] font-medium">
            {SPACE.waysTitle}
          </h2>
          <p className="mt-2 text-[1.05rem] text-[var(--wr-soft)]">{SPACE.waysLead}</p>
          <ul className="mt-4 list-none space-y-4 p-0">
            {SPACE.ways.map((w) => (
              <li key={w.id}>
                <Link href={w.href} className={card}>
                  <span className="flex items-start justify-between gap-3">
                    <span className="text-[1.3rem] font-semibold leading-snug">{w.title}</span>
                    <ArrowRight aria-hidden size={22} className="mt-1 flex-none text-[var(--wr-forest)]" />
                  </span>
                  <span className="mt-2 block text-[1rem] text-[var(--wr-soft)]">{w.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Already have a design, or want to look first" className="mt-8">
          <ButtonRow>
            <Button href="/w" variant="outline" size="large">
              {SPACE.open}
            </Button>
            <Button href="/games/wedding/sample" variant="outline" size="large">
              {SPACE.sample}
            </Button>
          </ButtonRow>
          <ul className="wr-hint m-0 mt-3 flex list-none flex-col gap-1 p-0">
            <li>
              <span className="font-semibold">{SPACE.open}:</span> {SPACE.openNote}
            </li>
            <li>
              <span className="font-semibold">{SPACE.sample}:</span> {SPACE.sampleNote}
            </li>
          </ul>
        </section>

        {/* lane TRUST: the designs this browser remembers, with Open and Forget */}
        <OnThisDevice className="mt-8" />

        <section aria-labelledby="space-library" className="mt-8 rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4">
          <h2 id="space-library" className="m-0 text-[1.2rem] font-medium">
            The shared library
          </h2>
          <p className="mt-1 text-[1rem] text-[var(--wr-soft)]">Designs people chose to share, plants for every climate and the helpers a tree likes. One library, so we can all learn from each other.</p>
          <ButtonRow className="mt-3">
            <Button href="/space/library" variant="outline">
              Look in the shared library
            </Button>
          </ButtonRow>
        </section>

        {/* lane SETTLE: a settlement of many domains */}
        <SettlementOnSpace />

        <section aria-labelledby="space-today" className={`mt-12 grid gap-8 ${SPACE.coming.length > 0 ? "sm:grid-cols-2" : ""}`}>
          <div>
            <h2 id="space-today" className="m-0 text-[1.3rem] font-medium">
              {SPACE.todayTitle}
            </h2>
            <ul className="mb-0 mt-3 list-disc space-y-2 pl-5 text-[1rem]">
              {SPACE.today.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
          {SPACE.coming.length > 0 ? (
            <div>
              <h2 id="space-coming" className="m-0 text-[1.3rem] font-medium">
                {SPACE.comingTitle}
              </h2>
              <ul className="mb-0 mt-3 list-disc space-y-2 pl-5 text-[1rem]">
                {SPACE.coming.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
        {SPACE.coming.length > 0 ? <p className="mt-4 text-[0.98rem] text-[var(--wr-soft)]">{SPACE.comingNote}</p> : null}

        <p className="mt-10 rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4 text-[1rem] text-[var(--wr-soft)]">{SPACE.privacy}</p>

        <section aria-labelledby="space-began" className="mt-10">
          <h2 id="space-began" className="m-0 text-[1.3rem] font-medium">
            {SPACE.began}
          </h2>
          <p className="mt-2 text-[1.05rem]">{SPACE.beganText}</p>
          <ButtonRow className="mt-3">
            <Button href="/games/wedding" variant="quiet">
              {SPACE.beganLink}
            </Button>
          </ButtonRow>
        </section>
      </div>
    </div>
  );
}
