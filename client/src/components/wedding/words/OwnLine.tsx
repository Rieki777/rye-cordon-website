/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A line that one partner may say their own way. It reads as a line, and a
 * quiet button turns it into a field that starts with what is there. The
 * field keeps itself when typing rests, the way every text here does. Emptied,
 * it goes back to the line that was given.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Field, TextArea } from "@/components/wedding/kit";
import { unsent, useKept, type KeepSave } from "@/components/wedding/kit/Kept";

export interface OwnLineProps {
  /** a name of its own: words that could not be sent wait under it when the reader looks at another page */
  as: string;
  /** what the field is called, for everyone who cannot see where it stands */
  label: string;
  hint?: ReactNode;
  /** what stands in the field when it opens: their own words, or the given line */
  start: string;
  /** the line that comes back when the field is emptied. "" where nothing was given. */
  given: string;
  /** whether the words are their own already */
  own: boolean;
  /** the button that opens the field */
  open: string;
  /** what the button says more to a screen reader, so many alike are told apart */
  openMore?: string;
  back?: string;
  done: string;
  maxLength: number;
  /** one line, such as a name */
  single?: boolean;
  onKeep: KeepSave;
  /** the line as it reads while the field is closed */
  children: ReactNode;
}

export default function OwnLine(p: OwnLineProps) {
  const [editing, setEditing] = useState(() => unsent.has(p.as));
  const opener = useRef<HTMLButtonElement>(null);
  // whoever closes the field stands on the button that opened it
  const closed = useRef(false);
  useEffect(() => {
    if (editing || !closed.current) return;
    closed.current = false;
    opener.current?.focus({ preventScroll: true });
  }, [editing]);
  const close = useCallback(() => {
    closed.current = true;
    setEditing(false);
  }, []);
  if (editing) return <Editing {...p} onDone={close} />;
  return (
    <>
      {p.children}
      <Button ref={opener} variant="quiet" className="wrt-way" onClick={() => setEditing(true)}>
        {p.open}
        {p.openMore ? <span className="sr-only">: {p.openMore}</span> : null}
      </Button>
    </>
  );
}

function Editing({ as, label, hint, start, given, own, back, done, maxLength, single, onKeep, onDone }: OwnLineProps & { onDone: () => void }) {
  const k = useKept(start, onKeep, { as });
  const box = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const area = box.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>("textarea, input");
    if (!area) return;
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  }, []);
  // the field closes once its words are kept. Words that did not save stay on the screen
  useEffect(() => {
    if (!leaving || k.state === "saving") return;
    if (k.state === "trouble") setLeaving(false);
    else onDone();
  }, [leaving, k.state, onDone]);
  const put = (text: string) => k.onChange({ target: { value: text } });
  const refill = () => {
    if (given && !k.value.trim()) put(given);
  };
  const field = {
    label,
    hint,
    maxLength,
    dir: "auto",
    value: k.value,
    onChange: k.onChange,
    onFocus: k.onFocus,
    onBlur: () => {
      refill();
      k.onBlur();
    },
  };
  return (
    <div ref={box} className="wrt-edit">
      {single ? <Field {...field} autoComplete="off" /> : <TextArea {...field} rows={3} />}
      {/* a fixed height, so the page below never jumps when this line changes */}
      <p className="wr-hint m-0 mt-1 min-h-[1.6em]" role="status" aria-live="polite">
        {k.state === "saving" ? "Keeping this" : k.state === "saved" ? "Kept" : k.state === "trouble" ? "That did not save. Your words are still here." : ""}
      </p>
      <div className="wrt-edit-row">
        <Button
          variant="outline"
          onClick={() => {
            refill();
            k.keepNow();
            setLeaving(true);
          }}
        >
          {done}
        </Button>
        {back && given && (own || k.value.trim() !== given) ? (
          <Button
            variant="quiet"
            onClick={() => {
              put(given);
              k.keepNow();
              setLeaving(true);
            }}
          >
            {back}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
