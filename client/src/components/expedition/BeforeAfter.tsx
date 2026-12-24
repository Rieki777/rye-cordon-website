/*
 * The rest stop: one village, two ways to bring people in. Before, a founder
 * writes documents and answers everything. Now the village plays a Game, and
 * the Game carries what the founder used to carry. Rye's voice, no dashes.
 */
import { Check, X, ArrowRight } from "lucide-react";
import { Link } from "wouter";
import "@/styles/trail.css";

const BARK = "#7a5230";
const SAP = "#3d5f2c";

const ROWS: Array<{ what: string; before: string; now: string }> = [
  {
    what: "Joining",
    before: "You read a long document, then wait for a call with the founder.",
    now: "You start a welcome quest and make your first move the same day.",
  },
  {
    what: "Questions",
    before: "Every question lands in the founder's inbox.",
    now: "The Game holds the answers: the history, the agreements, the decisions.",
  },
  {
    what: "Decisions",
    before: "The founder decides, or the meeting runs long.",
    now: "Anyone can propose a move, and the village plays it out together.",
  },
  {
    what: "Your work",
    before: "It counts if the founder happens to notice it.",
    now: "Every quest you finish shows up for the whole village.",
  },
  {
    what: "The risk",
    before: "The founder and the investors carry all of it.",
    now: "Everyone carries a share, and the Game holds it together.",
  },
  {
    what: "When the founder rests",
    before: "Everything stops.",
    now: "The Game keeps going.",
  },
];

export default function BeforeAfter() {
  return (
    <div className="ba">
      <div className="ba-head" aria-hidden="true">
        <span />
        <p className="mpe-mono ba-col" style={{ color: BARK }}>
          Before · the founder's documents
        </p>
        <p className="mpe-mono ba-col" style={{ color: SAP }}>
          Now · a Game the village plays
        </p>
      </div>
      <dl className="ba-rows">
        {ROWS.map((r) => (
          <div key={r.what} className="ba-row">
            <dt className="ba-what mpe-display">{r.what}</dt>
            <dd className="ba-cell ba-before">
              <X className="ba-icon" style={{ color: BARK }} aria-hidden="true" />
              <span>
                <span className="ba-when">Before: </span>
                {r.before}
              </span>
            </dd>
            <dd className="ba-cell ba-now">
              <Check className="ba-icon" style={{ color: SAP }} aria-hidden="true" />
              <span>
                <span className="ba-when">Now: </span>
                {r.now}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="ba-cta">
        <Link href="/work-with-me#village-title" className="mpe-btn mpe-btn-gold">
          Design your village's Game with me <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
        <a href="#your-path" className="mpe-btn mpe-btn-ghost">
          Ways to work with me
        </a>
      </div>
    </div>
  );
}
