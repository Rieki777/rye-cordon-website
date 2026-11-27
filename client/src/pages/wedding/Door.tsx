/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /games/wedding: the public door of the wedding rite. Rye speaks in the
 * first person, the page is open to everyone and to search engines, and
 * nothing here needs a wedding to exist. Two ways in: begin a wedding, or
 * walk through the sample. Every word comes from DOOR in copy.ts. The door
 * is one part of Space of Love now, and links back to /space.
 */

import { Link } from "wouter";
import { Button, ButtonRow, Eyebrow } from "@/components/wedding/kit";
import { DOOR } from "@shared/wedding/copy";
import "@/styles/wedding.css";

export default function Door() {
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
            className="block h-56 w-full rounded-2xl border border-[var(--wr-line)] object-cover object-[50%_9%] sm:h-72 md:h-80 md:object-[50%_17%]"
          />
        </picture>

        <header className="mt-6">
          <Eyebrow>
            <Link href="/space" className="inline-flex min-h-[44px] items-center text-inherit underline decoration-[var(--wr-line-strong)] underline-offset-4 hover:decoration-[var(--wr-forest)]">
              {DOOR.eyebrow}
            </Link>
          </Eyebrow>
          <h1 className="wr-title">{DOOR.title}</h1>
          <p className="wr-lead">{DOOR.lead}</p>
          <ButtonRow className="mt-6">
            <Button href="/w/new" size="large">
              {DOOR.begin}
            </Button>
            <Button href="/games/wedding/sample" variant="outline" size="large">
              {DOOR.sample}
            </Button>
          </ButtonRow>
        </header>

        <section aria-labelledby="door-steps" className="mt-12">
          <h2 id="door-steps" className="wr-label">
            {DOOR.stepsTitle}
          </h2>
          <ol className="mt-4 list-none space-y-5 p-0">
            {DOOR.steps.map((s, i) => (
              <li key={s.title} className="flex items-start gap-4">
                <span
                  aria-hidden
                  className="flex h-8 w-8 flex-none items-center justify-center rounded-full border-[1.5px] border-[var(--wr-forest)] bg-[var(--wr-card)] text-[0.8rem] text-[var(--wr-forest)]"
                  style={{ fontFamily: "var(--wr-mono)" }}
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="m-0 text-[1.15rem] font-semibold leading-tight">{s.title}</h3>
                  <p className="mt-1 text-[1rem] text-[var(--wr-soft)]">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-10 rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4 text-[1rem] text-[var(--wr-soft)]">{DOOR.privacy}</p>

        <section aria-labelledby="door-source" className="mt-12">
          <h2 id="door-source" className="m-0 text-[1.5rem] font-medium">
            Where this comes from
          </h2>
          {DOOR.source.map((p) => (
            <p key={p.slice(0, 24)} className="mt-3 text-[1.05rem] text-[var(--wr-ink)]">
              {p}
            </p>
          ))}
        </section>

        <p className="mt-8 text-[0.95rem] text-[var(--wr-soft)]">{DOOR.credit}</p>

        <ButtonRow className="mt-8">
          <Button href="/w/new">{DOOR.begin}</Button>
          <Button href="/games/wedding/sample" variant="outline">
            {DOOR.sample}
          </Button>
          <Button href="/space" variant="quiet">
            Back to Space of Love
          </Button>
        </ButtonRow>
      </div>
    </div>
  );
}
