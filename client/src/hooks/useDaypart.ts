/*
 * Day Arc: the site lives on Earth time. This hook resolves the visitor's
 * local hour into a "daypart" and an atmospheric tint. Consumed by <DayArc>,
 * which washes the parallax backgrounds in the light of the current hour.
 * Rechecks every few minutes so an open tab drifts with the real sky.
 */

import { useEffect, useState } from "react";

export type Daypart =
  | "night"
  | "dawn"
  | "morning"
  | "midday"
  | "golden"
  | "dusk";

export interface DaypartInfo {
  daypart: Daypart;
  /** Sky-glow color for the top of the viewport. */
  sky: string;
  /** Grounding color pooled at the bottom edge. */
  ground: string;
  /** Overall wash intensity (0 to 1). Midday is lightest, night deepest. */
  intensity: number;
  /** A short, human greeting for the hour. */
  greeting: string;
}

const TABLE: Record<Daypart, Omit<DaypartInfo, "daypart">> = {
  // Deep blue before first light, embers on the ground.
  night: {
    sky: "28, 42, 105",
    ground: "12, 18, 48",
    intensity: 0.5,
    greeting: "Burning low under the stars",
  },
  // Rose and gold as the sun clears the ridge.
  dawn: {
    sky: "240, 170, 150",
    ground: "150, 120, 130",
    intensity: 0.24,
    greeting: "First light over the gardens",
  },
  // Clear gold-green of the working morning.
  morning: {
    sky: "210, 190, 120",
    ground: "150, 170, 120",
    intensity: 0.16,
    greeting: "Morning in the NeighborGood",
  },
  // High clear light. Lightest touch so the art reads true.
  midday: {
    sky: "225, 210, 160",
    ground: "170, 180, 150",
    intensity: 0.1,
    greeting: "Midday sun in the clearing",
  },
  // Honey and amber of the golden hour.
  golden: {
    sky: "240, 185, 120",
    ground: "180, 130, 90",
    intensity: 0.22,
    greeting: "The long golden light",
  },
  // Violet dusk before the fire is lit.
  dusk: {
    sky: "160, 105, 165",
    ground: "58, 42, 92",
    intensity: 0.4,
    greeting: "Dusk before the fire circle",
  },
};

export function daypartForHour(hour: number): Daypart {
  if (hour < 5) return "night";
  if (hour < 8) return "dawn";
  if (hour < 11) return "morning";
  if (hour < 16) return "midday";
  if (hour < 19) return "golden";
  if (hour < 22) return "dusk";
  return "night";
}

export function useDaypart(): DaypartInfo {
  const [daypart, setDaypart] = useState<Daypart>(() =>
    daypartForHour(new Date().getHours())
  );

  useEffect(() => {
    const update = () => setDaypart(daypartForHour(new Date().getHours()));
    update();
    const id = window.setInterval(update, 4 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  return { daypart, ...TABLE[daypart] };
}
