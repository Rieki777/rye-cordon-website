/*
 * Day Arc atmospheric layer. Sits between the parallax background (-z-10) and
 * page content (z-10), so it tints the visible scenery in the light of the
 * visitor's local hour without ever touching text legibility. A top sky-glow
 * plus a grounding pool at the bottom. Transitions gently between hours;
 * honors prefers-reduced-motion by holding a static tint.
 */

import { useEffect } from "react";
import { useLocation } from "wouter";
import { useDaypart } from "@/hooks/useDaypart";

/* The night-world pages (home, /games) carry their own sky. */
const NIGHT_ROUTES = ["/", "/games"];

export default function DayArc() {
  const { daypart, sky, ground, intensity } = useDaypart();

  // Expose the daypart on <html> for any CSS or future features that want it.
  useEffect(() => {
    document.documentElement.setAttribute("data-daypart", daypart);
    return () => document.documentElement.removeAttribute("data-daypart");
  }, [daypart]);

  const [location] = useLocation();
  if (NIGHT_ROUTES.includes(location)) return null;

  return (
    <div
      aria-hidden="true"
      className="day-arc-layer fixed inset-0 pointer-events-none"
      style={{ zIndex: 1 }}
    >
      {/* Sky glow from the top */}
      <div
        className="absolute inset-x-0 top-0 h-[65vh] day-arc-fade"
        style={{
          background: `radial-gradient(120% 90% at 50% 0%, rgba(${sky}, ${intensity}) 0%, rgba(${sky}, ${intensity * 0.4}) 35%, transparent 70%)`,
        }}
      />
      {/* Grounding pool at the bottom */}
      <div
        className="absolute inset-x-0 bottom-0 h-[45vh] day-arc-fade"
        style={{
          background: `linear-gradient(to top, rgba(${ground}, ${intensity * 0.85}) 0%, rgba(${ground}, ${intensity * 0.3}) 40%, transparent 100%)`,
        }}
      />
    </div>
  );
}
