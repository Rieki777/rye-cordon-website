/*
 * Explore open roles: one board for every role open across Rye's games.
 * The data lives in data/roles.ts so new roles are one entry away.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import ScrollPainting from "@/components/ScrollPainting";
import Clearing from "@/components/living/Clearing";
import { GAMES, ROLES, type GameId, type Role } from "@/data/roles";
import "@/styles/roles.css";

const ACTION: Record<Role["kind"], string> = {
  Role: "Apply on the board",
  Voyage: "Book a voyage",
  Crew: "Find a crew",
  Contributor: "See the code",
};

export default function Roles() {
  const [game, setGame] = useState<GameId | "all">("all");
  useEffect(() => {
    document.title = "Explore open roles across the games | multiplayer.earth";
  }, []);
  const list = useMemo(() => (game === "all" ? ROLES : ROLES.filter((r) => r.game === game)), [game]);
  const ids = Object.keys(GAMES) as GameId[];

  return (
    <>
      <ScrollPainting painting="golden" />
      <div className="mpe">
        <div className="ex-wrap pt-28 md:pt-32 pb-24">
          <section className="ex-card fj-ruled md:max-w-[860px] !pt-9" aria-labelledby="roles-title">
            <p className="mpe-mono text-[0.75rem] mb-4" style={{ color: "var(--teal)" }}>
              The roles board · every game I'm building
            </p>
            <h1 id="roles-title" className="mpe-display text-[2.8rem] leading-[0.98] sm:text-6xl md:text-7xl">
              Explore open <span className="mpe-gold-text">roles.</span>
            </h1>
            <p className="mpe-serif-italic text-2xl mt-5 leading-snug">Characters fill roles. Find yours, in any of the games.</p>
            <p className="mpe-soft text-lg leading-relaxed mt-5 max-w-2xl">
              Every game I'm building needs players: a village in Costa Rica, a regenerative pirate ship in Cascadia, a civic
              game played across bioregions, and the open engine underneath them all. Here's everything open right now. I
              add to this board as the games grow.
            </p>
            <div className="flex flex-wrap gap-3 mt-7">
              <Link href="/contact?path=crew" className="mpe-btn mpe-btn-gold">
                Tell me what you'd bring
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link href="/work-with-me" className="mpe-btn mpe-btn-ghost">
                Work with me directly
              </Link>
            </div>
          </section>

          <Clearing />

          <div className="roles-filter mt-10" role="group" aria-label="Show roles from">
            <button type="button" aria-pressed={game === "all"} onClick={() => setGame("all")}>
              All games <span>{ROLES.length}</span>
            </button>
            {ids.map((g) => (
              <button key={g} type="button" aria-pressed={game === g} onClick={() => setGame(g)} style={{ ["--c" as string]: GAMES[g].color }}>
                <i aria-hidden="true" />
                {GAMES[g].name} <span>{ROLES.filter((r) => r.game === g).length}</span>
              </button>
            ))}
          </div>

          <ul className="roles-grid mt-6">
            {list.map((r) => {
              const g = GAMES[r.game];
              return (
                <li key={r.id} className="roles-card" style={{ ["--c" as string]: g.color }}>
                  <p className="roles-meta">
                    <span className="roles-game">{g.name}</span>
                    <span>{r.kind}</span>
                    {!r.where && <span>{g.place}</span>}
                  </p>
                  <h2 className="mpe-display text-[1.6rem] leading-tight mt-3">{r.title}</h2>
                  <p className="mpe-soft mt-2 leading-relaxed flex-1">{r.body}</p>
                  {(r.where || r.commitment) && (
                    <dl className="roles-facts">
                      {r.where && (
                        <div>
                          <dt>Where</dt>
                          <dd>{r.where}</dd>
                        </div>
                      )}
                      {r.commitment && (
                        <div>
                          <dt>Time</dt>
                          <dd>{r.commitment}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                  <div className="flex flex-wrap items-center gap-3 mt-5">
                    <a href={r.href} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold !py-2.5">
                      {ACTION[r.kind]}
                      <ArrowUpRight className="w-4 h-4" />
                    </a>
                    <Link href={`/contact?path=crew&role=${r.id}`} className="mpe-link text-sm">
                      Ask me about it
                    </Link>
                    <span className="roles-status">{g.status}</span>
                  </div>
                </li>
              );
            })}
          </ul>

          <Clearing />

          <section className="ex-card mt-12 md:max-w-[860px] md:mx-auto text-center" aria-labelledby="roles-none">
            <h2 id="roles-none" className="mpe-display text-3xl md:text-4xl">Don't see your role yet?</h2>
            <p className="mpe-soft text-lg mt-3 max-w-xl mx-auto">
              Some of the best roles in these games were invented by the person who showed up. Tell me what you love creating
              and which game is calling you.
            </p>
            <div className="flex flex-wrap justify-center gap-3 mt-6">
              <Link href="/contact?path=crew" className="mpe-btn mpe-btn-gold">
                Talk it out with me
                <ArrowRight className="w-4 h-4" />
              </Link>
              {ids.map((g) => (
                <a key={g} href={GAMES[g].door} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost">
                  {GAMES[g].doorLabel}
                  <ArrowUpRight className="w-4 h-4" />
                </a>
              ))}
            </div>
            <p className="mpe-hand text-2xl mt-6">I answer within a few business days, and I add roles as the games grow.</p>
          </section>
        </div>
      </div>
    </>
  );
}
