/*
 * Interactive NeighborGood. The village illustration becomes explorable:
 * tap or hover a marker to open a short vignette drawn from the book. Fully
 * keyboard operable (Tab to markers, Enter/Space to open, Escape to close).
 * Markers pulse gently, held still under prefers-reduced-motion via CSS.
 */

import { useState } from "react";
import { Home, Sprout, Droplets, PawPrint, Heart, Route, X } from "lucide-react";

interface Spot {
  id: string;
  x: number; // percent across the image
  y: number; // percent down the image
  icon: typeof Home;
  title: string;
  blurb: string;
}

const SPOTS: Spot[] = [
  {
    id: "homes",
    x: 54,
    y: 33,
    icon: Home,
    title: "The Homes",
    blurb:
      "Passive heated and cooled houses woven into living trees, with greenhouse air shared into the bedrooms. You wake breathing a rainforest.",
  },
  {
    id: "bridges",
    x: 69,
    y: 27,
    icon: Route,
    title: "The Commons",
    blurb:
      "Canopy bridges link the households into one NeighborGood: up to 144 families co-stewarding the land like a transparent, regenerative homeowners association.",
  },
  {
    id: "food-forest",
    x: 64,
    y: 74,
    icon: Sprout,
    title: "The Food Forest",
    blurb:
      "Apples woven with grapes and beans overhead, raised beds below. Half of every meal is picked plant-to-mouth, at its most alive.",
  },
  {
    id: "waters",
    x: 31,
    y: 51,
    icon: Droplets,
    title: "The Waters",
    blurb:
      "A waterfall and river the neighborhood keeps drinkable and alive. Healing the water is part of the daily work of living here.",
  },
  {
    id: "rewilding",
    x: 14,
    y: 85,
    icon: PawPrint,
    title: "The Rewilding",
    blurb:
      "Bear, deer, otter, and a returning wolf pack. As the land heals, keystone species come home, and children grow up among animal friends.",
  },
  {
    id: "family",
    x: 61,
    y: 90,
    icon: Heart,
    title: "The Family",
    blurb:
      "Children roam a hectare ringed by a living fence, safe to wander. They will never know the world we are leaving behind.",
  },
];

export default function NeighborGoodMap({
  src,
  alt,
}: {
  src: string;
  alt: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const activeSpot = SPOTS.find((s) => s.id === active) ?? null;

  return (
    <div
      className="relative rounded-2xl overflow-hidden shadow-2xl select-none"
      onKeyDown={(e) => {
        if (e.key === "Escape") setActive(null);
      }}
    >
      <img src={src} alt={alt} className="w-full h-auto block" loading="lazy" />

      {/* Markers */}
      {SPOTS.map((spot) => {
        const Icon = spot.icon;
        const isActive = spot.id === active;
        return (
          <button
            key={spot.id}
            type="button"
            aria-label={`${spot.title}. ${isActive ? "Close" : "Open"} vignette.`}
            aria-pressed={isActive}
            onClick={() => setActive(isActive ? null : spot.id)}
            className="ng-marker absolute -translate-x-1/2 -translate-y-1/2 group flex items-center justify-center w-11 h-11"
            style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
          >
            <span
              className={`ng-marker-dot flex items-center justify-center rounded-full border-2 border-cream/90 shadow-lg transition-all duration-300 ${
                isActive
                  ? "w-10 h-10 bg-gold-warm scale-110"
                  : "w-8 h-8 bg-emerald-deep/90 group-hover:bg-gold-warm"
              }`}
            >
              <Icon className="w-4 h-4 text-cream" />
            </span>
            {/* Hover / focus label */}
            <span
              className={`pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-2 whitespace-nowrap rounded-full bg-emerald-deep/90 text-cream text-xs font-semibold px-3 py-1 shadow-lg transition-opacity duration-200 ${
                isActive ? "opacity-0" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
              }`}
            >
              {spot.title}
            </span>
          </button>
        );
      })}

      {/* Vignette panel */}
      {activeSpot && (
        <div className="absolute inset-x-0 bottom-0 p-3 md:p-4">
          <div className="ng-panel bg-white/90 backdrop-blur-md rounded-xl shadow-2xl p-4 md:p-5 max-w-xl mx-auto relative">
            <button
              type="button"
              onClick={() => setActive(null)}
              aria-label="Close vignette"
              className="absolute top-3 right-3 text-foreground/40 hover:text-foreground/70 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
            <h4
              className="text-lg text-emerald-deep mb-1 pr-6"
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              {activeSpot.title}
            </h4>
            <p className="text-foreground/75 leading-relaxed text-sm md:text-base">
              {activeSpot.blurb}
            </p>
          </div>
        </div>
      )}

      {/* Idle hint */}
      {!activeSpot && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 pointer-events-none">
          <span className="bg-emerald-deep/80 text-cream text-xs font-medium px-3 py-1.5 rounded-full shadow-lg">
            Explore the NeighborGood
          </span>
        </div>
      )}
    </div>
  );
}
