/*
 * Light mode: when a phone asks to save data, or has very little memory, the
 * heavy extras rest (the seed's WebGL bloom, the airships, the forest sound).
 * The trail, the planting and everything you read stay the same.
 */

type Nav = Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };

function detect() {
  if (typeof window === "undefined") return false;
  try {
    const n = navigator as Nav;
    if (n.connection?.saveData) return true;
    if (typeof n.deviceMemory === "number" && n.deviceMemory <= 2) return true;
    if (window.matchMedia?.("(prefers-reduced-data: reduce)").matches) return true;
  } catch {
    /* no hints is fine */
  }
  return false;
}

export const LITE = detect();
if (LITE && typeof document !== "undefined") document.documentElement.classList.add("lite");
