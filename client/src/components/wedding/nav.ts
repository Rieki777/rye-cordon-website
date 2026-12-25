/*
 * Finding your way inside a wedding. Every address is
 * <base>/<stage>[/<id>], where base is "/w/<sid>" for a real wedding and
 * "/games/wedding/sample" for the sample. Screens use this hook, so the same
 * screen works in both. In the sample, an address also keeps whose eyes you
 * are looking through (?as=household), so a tap never turns a guest back into
 * the couple.
 */

import { useCallback, useMemo } from "react";
import { useLocation } from "wouter";
import { homeStage, isStage, type StageId } from "@shared/wedding/stages";
import { useWedding } from "./store";

export interface StageNav {
  /** the stage this address shows */
  stage: StageId;
  /** the optional last part of the address: a gift id on the circle, a household id on the visiting */
  id?: string;
  /** the address of a stage, for links. In the sample, a household's or an elder's address already carries a query. */
  href: (stage: StageId, id?: string) => string;
  /** go to a stage */
  go: (stage: StageId, id?: string) => void;
}

/** Put the focus on a page's name, so a keyboard and a screen reader start where the page starts. It moves nothing on the screen. */
export function focusTitle(h1: HTMLElement) {
  h1.tabIndex = -1;
  h1.style.outline = "none";
  h1.focus({ preventScroll: true });
}

export function useStage(): StageNav {
  const { base, suffix = "", view } = useWedding();
  const [location, navigate] = useLocation();
  const rest = location.startsWith(base) ? location.slice(base.length) : "";
  const [, first, second] = rest.split("/");
  const stage: StageId = first && isStage(first) ? first : homeStage(view.role);
  const href = useCallback((s: StageId, id?: string) => `${base}/${s}${id ? `/${id}` : ""}${suffix}`, [base, suffix]);
  const go = useCallback((s: StageId, id?: string) => navigate(href(s, id)), [navigate, href]);
  return useMemo(() => ({ stage, id: second || undefined, href, go }), [stage, second, href, go]);
}
