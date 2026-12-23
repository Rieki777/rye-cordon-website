/*
 * Sources: where the numbers on this site come from.
 * Rye's voice. No em-dashes.
 */

import { useEffect } from "react";
import { Link } from "wouter";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import ScrollPainting from "@/components/ScrollPainting";
import Clearing from "@/components/living/Clearing";
import { SOURCES } from "@/data/facts";
import "@/styles/journal.css";

export default function Sources() {
  useEffect(() => {
    document.title = "Sources | multiplayer.earth";
  }, []);
  return (
    <>
      <ScrollPainting painting="golden" />
      <div className="mpe">
        <div className="ex-wrap pt-28 md:pt-32 pb-24">
          <section className="ex-card fj-ruled md:max-w-[860px] !pt-9" aria-labelledby="sources-title">
            <p className="mpe-mono text-[0.75rem] mb-4" style={{ color: "var(--teal)" }}>
              Sources · where the numbers come from
            </p>
            <h1 id="sources-title" className="mpe-display text-[2.6rem] leading-[0.98] sm:text-6xl">
              The numbers, <span className="mpe-gold-text">and where they live.</span>
            </h1>
            <p className="mpe-soft text-lg leading-relaxed mt-5 max-w-2xl">
              The numbers this site leans on, with where each comes from. If you need more detail for a grant, an article or a
              stage introduction, write to me and I'll send what I have.
            </p>
            <ul className="sources-list mt-8">
              {SOURCES.map((s) => (
                <li key={s.claim}>
                  <p className="mpe-display text-2xl leading-tight">{s.claim}</p>
                  <p className="mpe-soft leading-relaxed mt-1">{s.detail}</p>
                  {s.href &&
                    (s.href.startsWith("http") ? (
                      <a href={s.href} target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo text-sm mt-2">
                        {s.where} <ArrowUpRight className="w-4 h-4" />
                      </a>
                    ) : (
                      <Link href={s.href} className="mpe-link mpe-link-solo text-sm mt-2">
                        {s.where} <ArrowRight className="w-4 h-4" />
                      </Link>
                    ))}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-3 mt-8">
              <Link href="/contact?path=wildcard" className="mpe-btn mpe-btn-gold">
                Ask me for detail
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link href="/journey" className="mpe-btn mpe-btn-ghost">
                Read my full story
              </Link>
            </div>
          </section>
          <Clearing />
        </div>
      </div>
    </>
  );
}
