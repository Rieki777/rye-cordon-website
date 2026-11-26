/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The gathering form, on its own so the festivities and the living map both
 * use it. It can start filled in (a holiday's day and name, a game's title),
 * and the person changes anything before it is added.
 */

import { useId, useState, type FormEvent } from "react";
import { Button, ButtonRow, Field, TextArea } from "@/components/wedding/kit";
import { LIMITS } from "@shared/wedding/types";

export interface GatheringValues {
  date: string;
  time: string;
  title: string;
  where: string;
  note: string;
}

export function GatheringForm({
  initial,
  busy,
  submitLabel,
  onSave,
  onCancel,
  clearOnSave,
  onChange,
}: {
  initial?: Partial<GatheringValues>;
  busy: boolean;
  submitLabel: string;
  onSave: (v: GatheringValues) => Promise<boolean | void>;
  onCancel?: () => void;
  clearOnSave?: boolean;
  /** called when the person types into the form */
  onChange?: () => void;
}) {
  const blank: GatheringValues = { date: initial?.date ?? "", time: initial?.time ?? "", title: initial?.title ?? "", where: initial?.where ?? "", note: initial?.note ?? "" };
  const [v, setV] = useState<GatheringValues>(blank);
  // a form just cleared after adding has nothing missing to point at yet
  const [fresh, setFresh] = useState(false);
  const mid = useId();
  const missing = fresh ? "" : !v.date ? "Choose the day first." : !v.title.trim() ? "Say what is happening." : "";
  const set = (k: keyof GatheringValues) => (e: { target: { value: string } }) => {
    setFresh(false);
    onChange?.();
    setV((x) => ({ ...x, [k]: e.target.value }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!v.date || !v.title.trim()) return;
    const ok = await onSave({ ...v, title: v.title.trim(), where: v.where.trim(), note: v.note.trim() });
    if (ok && clearOnSave) {
      setV({ date: "", time: "", title: "", where: "", note: "" });
      setFresh(true);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Day" type="date" value={v.date} onChange={set("date")} required />
        <Field label="Time, if there is one" type="time" value={v.time} onChange={set("time")} />
      </div>
      <Field label="What is happening" value={v.title} maxLength={LIMITS.name} onChange={set("title")} required />
      <Field label="Where" value={v.where} maxLength={LIMITS.name} onChange={set("where")} />
      <TextArea label="A note" rows={2} value={v.note} maxLength={LIMITS.note} onChange={set("note")} />
      <ButtonRow>
        <Button type="submit" disabled={busy || !v.date || !v.title.trim()} aria-describedby={missing ? mid : undefined}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </ButtonRow>
      {missing ? (
        <p id={mid} className="wr-hint" style={{ margin: "6px 0 0" }}>
          {missing}
        </p>
      ) : null}
    </form>
  );
}
