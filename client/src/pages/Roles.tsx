/*
 * The roles board: every role open across Rye's games, pinned in one place.
 * The data lives in data/roles.ts, so a new role is one entry away. A voyage
 * on the ship is something you rent, so it stands apart after the roles.
 * Rye's voice. No em-dashes.
 */

import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight, ArrowUpRight, DoorOpen } from "lucide-react";
import { Clearing, JournalCard, JournalHead, JournalPage, Plate, Polaroid } from "@/components/journal/Journal";
import { GAMES, ROLES, VOYAGE, type GameId, type Role } from "@/data/roles";
import "@/styles/roles.css";

const countOf = (g: GameId) => ROLES.filter((r) => r.game === g).length;
/** only the games with a role open right now */
const OPEN = (Object.keys(GAMES) as GameId[]).filter((g) => countOf(g) > 0);

function RoleCard({ r }: { r: Role }) {
  const g = GAMES[r.game];
  return (
    <li className="ro-card" style={{ ["--c" as string]: g.color }}>
      <p className="ro-kind">
        <span>{g.name}</span>
        <span>
          {r.kind}
          {r.team && ` · ${r.team}`}
        </span>
        <i>{g.status}</i>
      </p>
      <h2 className="mpe-display">{r.title}</h2>
      <p className="ro-body">{r.body}</p>
      <dl className="ro-facts">
        <div>
          <dt>Where</dt>
          <dd>{r.where ?? g.place}</dd>
        </div>
        {r.commitment && (
          <div>
            <dt>Time</dt>
            <dd>{r.commitment}</dd>
          </div>
        )}
      </dl>
      <div className="ro-do">
        {g.doorNote && (
          <p className="ro-door">
            <DoorOpen className="w-4 h-4" aria-hidden="true" />
            {g.doorNote}
          </p>
        )}
        <a href={r.href} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold" aria-label={`${r.action}: ${r.title}, opens in a new tab`}>
          {r.action}
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </a>
        <Link href={`/contact?path=crew&role=${r.id}`} className="mpe-link mpe-link-solo" aria-label={`Ask me about it: ${r.title}`}>
          Ask me about it
        </Link>
      </div>
    </li>
  );
}

export default function Roles() {
  const [game, setGame] = useState<GameId | "all">("all");
  const list = game === "all" ? ROLES : ROLES.filter((r) => r.game === game);

  return (
    <JournalPage className="ro">
      <JournalHead
        className="ro-head"
        eyebrow="Open roles · every game I'm building"
        title={
          <>
            Find the role <span className="mpe-gold-text">that's yours.</span>
          </>
        }
      >
        <p>
          Every game needs its people. Here's what's open.
          <span className="ro-more">
            {" "}
            You'll find a village in Costa Rica, a civic game played across bioregions, and the open engine underneath them all. I add to this board
            as the games grow.
          </span>
        </p>
      </JournalHead>

      <section className="ro-board" aria-label="The roles">
        {/* a filter earns its place once there are enough cards to look through */}
        {ROLES.length > 4 && (
          <div className="ro-filter" role="group" aria-label="Show roles from">
            <button type="button" aria-pressed={game === "all"} onClick={() => setGame("all")}>
              All <span>{ROLES.length}</span>
            </button>
            {OPEN.map((g) => (
              <button key={g} type="button" aria-pressed={game === g} onClick={() => setGame(g)} style={{ ["--c" as string]: GAMES[g].color }}>
                <i aria-hidden="true" />
                {GAMES[g].name} <span>{countOf(g)}</span>
              </button>
            ))}
          </div>
        )}
        <p className="sr-only" role="status">
          {list.length === 1 ? "1 role" : `${list.length} roles`}
        </p>
        <ul className="ro-grid">
          {list.map((r) => (
            <RoleCard key={r.id} r={r} />
          ))}
        </ul>
      </section>

      <Clearing />

      <JournalCard side="left" width={920} className="ro-voyage" aria-label={VOYAGE.title}>
        <Polaroid
          src="/images/games/ship-crater-lake-day.webp"
          width={1280}
          height={960}
          sizes="(min-width: 860px) 360px, 88vw"
          tilt={-1.6}
          position="50% 72%"
          alt="The ReGen Ship parked above Crater Lake on a clear summer day"
          caption="flagship of the fleet"
        />
        <div>
          <p className="jr-eyebrow">Or come sailing · {GAMES.ship.name}</p>
          <h2 className="mpe-display jr-h2">{VOYAGE.title}</h2>
          <p className="ro-body">{VOYAGE.body}</p>
          <div className="ro-do">
            <a href={VOYAGE.href} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold">
              {VOYAGE.action}
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </a>
            <Link href={`/contact?path=crew&role=${VOYAGE.id}`} className="mpe-link mpe-link-solo" aria-label="Ask me about a voyage">
              Ask me about it
            </Link>
          </div>
        </div>
      </JournalCard>

      <JournalCard side="right" width={1000} className="ro-none">
        <div>
          <h2 className="mpe-display jr-h2">
            Don't see <em>your role</em> yet?
          </h2>
          <p className="ro-body">
            Some of the best roles in these games were invented by the person who showed up. Tell me what you love creating and which game is calling
            you.
          </p>
          <div className="ro-do">
            <Link href="/contact?path=crew" className="mpe-btn mpe-btn-gold">
              Tell me what you'd bring
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
          <p className="jr-hand">I answer within a few business days</p>
        </div>
        <Plate
          src="/images/quest/crew.webp"
          srcSet="/images/quest/crew-sm.webp 560w, /images/quest/crew.webp 1100w"
          sizes="(min-width: 860px) 440px, 88vw"
          width={1100}
          height={600}
          alt="Watercolor of neighbors building an earthship together from earth, tires and timber"
        />
      </JournalCard>
    </JournalPage>
  );
}
