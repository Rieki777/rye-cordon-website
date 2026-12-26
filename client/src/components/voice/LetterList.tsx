/*
 * Who said yes to Rye's letters, at the end of the private inbox: how many
 * there are, the list to take along as a file, and a way off it for somebody
 * who asks. The list itself lives beside the messages (server/letterList.ts).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, RotateCcw } from "lucide-react";

interface Person {
  id: string;
  email: string;
  since: string;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const cell = (s: string) => `"${s.replace(/"/g, '""')}"`;

export default function LetterList() {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** taking somebody off takes two presses: whose second press is offered, and whether it is on its way or didn't work */
  const [sure, setSure] = useState<{ id: string; is: "asked" | "going" | "failed" } | null>(null);
  const count = useRef<HTMLParagraphElement>(null);

  const load = useCallback(() => {
    setFailed(false);
    fetch("/api/inbox/letters", { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<{ people: Person[] }>) : Promise.reject()))
      .then((body) => setPeople(body.people))
      .catch(() => setFailed(true)); // a list that can't be read must never look like an empty one
  }, []);
  useEffect(load, [load]);

  const takeAlong = () => {
    const rows = [["email", "joined"], ...(people ?? []).map((p) => [p.email, p.since.slice(0, 10)])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "my-letters.csv" });
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const takeOff = async (id: string) => {
    setSure({ id, is: "going" });
    const gone = await fetch(`/api/inbox/letters/${id}`, { method: "DELETE", credentials: "same-origin" })
      .then((r) => r.ok)
      .catch(() => false);
    if (!gone) return setSure({ id, is: "failed" });
    setSure(null);
    setPeople((list) => list?.filter((p) => p.id !== id) ?? null);
    count.current?.focus(); // the button that was pressed is gone with its row
  };

  return (
    <div className="ib-letters">
      {failed ? (
        <div role="alert">
          <p>The list couldn't be read just now.</p>
          <button type="button" onClick={load} className="mpe-btn mpe-btn-ghost mt-4">
            <RotateCcw className="w-4 h-4" aria-hidden="true" /> Try again
          </button>
        </div>
      ) : people === null ? (
        <p className="mpe-soft">Reading the list...</p>
      ) : (
        <>
          <p ref={count} tabIndex={-1} className="ib-letters-count">
            {people.length === 0 ? "Nobody has said yes yet. Whoever does will stand here." : people.length === 1 ? "One person said yes to your letters." : `${people.length} people said yes to your letters.`}
          </p>
          {people.length > 0 && (
            <>
              <button type="button" onClick={takeAlong} className="mpe-btn mpe-btn-ghost">
                <Download className="w-4 h-4" aria-hidden="true" /> Download the list
              </button>
              <details>
                <summary>See who they are</summary>
                <ul>
                  {people.map((p) => {
                    const mine = sure?.id === p.id ? sure.is : null;
                    return (
                      <li key={p.id}>
                        <span>
                          {p.email} <small>since {day(p.since)}</small>
                        </span>
                        {mine ? (
                          <span className="ib-letters-do">
                            <button type="button" disabled={mine === "going"} onClick={() => void takeOff(p.id)}>
                              {mine === "going" ? "Taking them off" : "Take them off"}
                            </button>
                            <button type="button" onClick={() => setSure(null)}>
                              Keep them
                            </button>
                            <span role="status">{mine === "failed" ? "That didn't work. Try again in a moment." : ""}</span>
                          </span>
                        ) : (
                          <button type="button" onClick={() => setSure({ id: p.id, is: "asked" })} aria-label={`Take ${p.email} off the list`}>
                            Take off
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            </>
          )}
        </>
      )}
    </div>
  );
}
