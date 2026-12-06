/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A date as exact or as loose as a couple likes (lane LOVE): no date, a year,
 * a season, a month or a day. It keeps itself the moment it is whole: a
 * finished year, a season picked, a day picked. Choosing "No date" takes it out.
 */

import { useEffect, useId, useState } from "react";
import { Field, Segmented, Select } from "@/components/wedding/kit";
import { LOVE, SEASONS, type Season } from "@shared/wedding/love/copy";
import { MONTH_NAMES, exactnessOf, looseString, parseLoose, type Exactness, type LooseParts } from "@shared/wedding/love/story";

type How = Exactness | "none";

export function LooseDateField({ label, saved, onKeep }: { label: string; saved: string | undefined; onKeep: (value: string | null) => unknown }) {
  const parsed = parseLoose(saved);
  const [how, setHow] = useState<How>(parsed ? exactnessOf(parsed) : "none");
  const [year, setYear] = useState(parsed ? String(parsed.year) : "");
  const [season, setSeason] = useState<Season | "">(parsed?.season ?? "");
  const [month, setMonth] = useState(parsed?.month ? String(parsed.month) : "");
  const [day, setDay] = useState(parsed?.day ? looseString(parsed) : "");
  const hid = useId();

  // a date kept on the other phone arrives here
  useEffect(() => {
    const p = parseLoose(saved);
    if (!p) return;
    setHow(exactnessOf(p));
    setYear(String(p.year));
    setSeason(p.season ?? "");
    setMonth(p.month ? String(p.month) : "");
    setDay(p.day ? looseString(p) : "");
  }, [saved]);

  const keep = (next: { how?: How; year?: string; season?: Season | ""; month?: string; day?: string }) => {
    const h = next.how ?? how;
    const y = Number(next.year ?? year);
    let parts: LooseParts | null = null;
    if (h === "none") {
      if (saved) void onKeep(null);
      return;
    }
    if (h === "day") parts = parseLoose(next.day ?? day);
    else if (/^\d{4}$/.test(String(next.year ?? year))) {
      if (h === "year") parts = { year: y };
      else if (h === "season" && (next.season ?? season)) parts = { year: y, season: (next.season ?? season) as Season };
      else if (h === "month" && (next.month ?? month)) parts = { year: y, month: Number(next.month ?? month) };
    }
    const s = parts && parseLoose(looseString(parts)) ? looseString(parts) : null;
    if (s && s !== saved) void onKeep(s);
  };

  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby={hid}>
      <p id={hid} className="wr-label m-0">
        {label}
      </p>
      <Segmented
        label={`${label}: ${LOVE.date.how}`}
        hideLabel
        options={[
          { value: "none", label: LOVE.date.none },
          { value: "year", label: LOVE.date.year },
          { value: "season", label: LOVE.date.season },
          { value: "month", label: LOVE.date.month },
          { value: "day", label: LOVE.date.day },
        ]}
        value={how}
        onChange={(h) => {
          setHow(h);
          keep({ how: h });
        }}
      />
      {how === "year" || how === "season" || how === "month" ? (
        <div className="flex flex-wrap gap-3">
          <Field
            className="w-[8.5rem]"
            label={LOVE.date.yearLabel}
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            autoComplete="off"
            value={year}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "").slice(0, 4);
              setYear(v);
              if (v.length === 4) keep({ year: v });
            }}
          />
          {how === "season" ? (
            <Select
              className="min-w-[9rem]"
              label={LOVE.date.seasonLabel}
              value={season}
              onChange={(e) => {
                const v = e.target.value as Season | "";
                setSeason(v);
                keep({ season: v });
              }}
              options={[{ value: "", label: "Choose one" }, ...SEASONS.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) }))]}
            />
          ) : null}
          {how === "month" ? (
            <Select
              className="min-w-[10rem]"
              label={LOVE.date.monthLabel}
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                keep({ month: e.target.value });
              }}
              options={[{ value: "", label: "Choose one" }, ...MONTH_NAMES.map((m, i) => ({ value: String(i + 1), label: m }))]}
            />
          ) : null}
        </div>
      ) : null}
      {how === "day" ? (
        <Field
          className="max-w-[14rem]"
          label={LOVE.date.dayLabel}
          type="date"
          min="1800-01-01"
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            keep({ day: e.target.value });
          }}
        />
      ) : null}
    </div>
  );
}
