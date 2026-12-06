/*
 * The Storyteller's quick form on /contact. Validation works like the
 * "About you" step: messages appear under each field, the field is marked
 * aria-invalid and points at its message, and focus moves to the first
 * field that needs attention. Rye's voice. No em-dashes.
 */

import { useState } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { QUICK_REQUIRED, quickErrors, type QuickBooking, type QuickField } from "./quickBooking";

const FIELDS: Array<{ id: QuickField; label: string; auto?: string; hint?: string; textarea?: boolean; max: number }> = [
  { id: "event", label: "Event name", max: 200 },
  { id: "dates", label: "Date or dates", hint: "A rough window is fine", max: 200 },
  { id: "city", label: "City, or \"online\"", auto: "address-level2", max: 200 },
  { id: "audience", label: "Audience size", hint: "A guess is fine", max: 120 },
  { id: "budget", label: "Your budget range (optional)", hint: "Whatever you have set aside, even if it's a range", max: 200 },
  { id: "notes", label: "Anything else I should know? (optional)", textarea: true, max: 4000 },
];

const inputCls =
  "mt-2 w-full rounded-md bg-[#fffdf6] border-[1.5px] border-[color:var(--ink)] px-4 text-[1rem] focus:outline-none focus:border-[color:var(--gold)]";

export default function QuickBookingForm({
  value,
  onChange,
  onSend,
  onBack,
  sending,
  error,
}: {
  value: QuickBooking;
  onChange: (v: QuickBooking) => void;
  onSend: () => void;
  onBack: () => void;
  sending: boolean;
  error: string | null;
}) {
  const [tried, setTried] = useState(false);
  const errors = quickErrors(value);

  return (
    <form
      noValidate
      className="max-w-xl"
      aria-label="Quick booking form"
      onSubmit={(e) => {
        e.preventDefault();
        const first = QUICK_REQUIRED.find((f) => errors[f]);
        if (first) {
          setTried(true);
          document.getElementById(`qb-${first}`)?.focus();
          return;
        }
        setTried(false);
        onSend();
      }}
    >
      <div className="space-y-5">
        {FIELDS.map((f) => {
          const id = `qb-${f.id}`;
          const msg = tried ? errors[f.id] : undefined;
          const describedBy = [f.hint ? `${id}-hint` : null, msg ? `${id}-msg` : null].filter(Boolean).join(" ") || undefined;
          const common = {
            id,
            name: f.id,
            value: value[f.id],
            maxLength: f.max,
            required: QUICK_REQUIRED.includes(f.id),
            "aria-invalid": msg ? true : undefined,
            "aria-describedby": describedBy,
            autoComplete: f.auto ?? "off",
          } as const;
          return (
            <label key={f.id} htmlFor={id} className="block">
              <span className="mpe-mono text-[0.75rem] mpe-soft">{f.label}</span>
              {f.hint && (
                <span id={`${id}-hint`} className="block mpe-faint text-sm mt-0.5">
                  {f.hint}
                </span>
              )}
              {f.textarea ? (
                <textarea
                  {...common}
                  rows={4}
                  onChange={(e) => onChange({ ...value, [f.id]: e.target.value })}
                  className={`${inputCls} py-3 min-h-[7.5rem]`}
                />
              ) : (
                <input
                  {...common}
                  type="text"
                  onChange={(e) => onChange({ ...value, [f.id]: e.target.value })}
                  className={`${inputCls} h-12`}
                />
              )}
              {msg && (
                <span id={`${id}-msg`} className="block text-sm mt-1.5" style={{ color: "#8a3b1e" }}>
                  {msg}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-6 font-medium" style={{ color: "#8a3b1e" }}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-4 mt-8">
        <button type="button" onClick={onBack} className="mpe-btn mpe-btn-ghost" disabled={sending}>
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <button type="submit" disabled={sending} className="mpe-btn mpe-btn-gold disabled:opacity-60">
          <Send className="w-4 h-4" />
          {sending ? "Sending to Rye..." : "Send it to Rye"}
        </button>
      </div>
    </form>
  );
}
