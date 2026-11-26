/*
 * /w: where a wedding link lands. The link is /w#<key>. The part after the #
 * never reaches the server in an address, so this page reads it, trades it
 * once for a session cookie (POST /api/w/open), and moves on to the wedding.
 * A partner's key is then dropped from the address bar. A guest or an elder
 * keeps theirs, so the same link opened again in another browser still works.
 * With no key at all, lane F's EnterHelp shows how to get back in. A key
 * the server says is shut for now ("closed") gets the closed page.
 */

import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import EnterHelp, { CircleClosed } from "@/components/wedding/journey/EnterHelp";
import { linkRole, rememberLink } from "@/components/wedding/journey/linkMemory";
import { Fallback } from "@/components/wedding/journey/Shell";
import { firstViews, keyFromHash, weddingApi, type Trouble } from "@/components/wedding/store";
import { landingStage } from "@/components/wedding/journey/welcome";
import { preloadStage } from "./registry";
import "@/styles/wedding.css";

export default function Enter() {
  const [, navigate] = useLocation();
  const [trouble, setTrouble] = useState<Trouble | "none" | null>(null);
  const [circle, setCircle] = useState(false);

  useEffect(() => {
    const hash = window.location.hash;
    const how = keyFromHash(hash);
    if (!how) {
      setTrouble("none");
      return;
    }
    let alive = true;
    // the design is where nearly everyone lands: fetch it while the key is being traded
    preloadStage("design");
    void weddingApi.open(how).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        // a link that once opened for an elder, a household or a guest gets their own words, never the sign-in
        if ("key" in how && (r.error === "not-found" || r.error === "closed") && linkRole(how.key)) setCircle(true);
        setTrouble(r.error);
        return;
      }
      const { sid, view } = r.data;
      if ("key" in how) rememberLink(how.key, view.role);
      firstViews.set(sid, view);
      const stage = landingStage(view);
      preloadStage(stage);
      const to = `/w/${sid}/${stage}`;
      // partners get a clean address; guests and elders keep their key after the #
      navigate(view.role === "partner" ? to : `${to}${hash}`, { replace: true });
    });
    return () => {
      alive = false;
    };
  }, [navigate]);

  if (trouble === null) return <Fallback status="loading" />;
  if (circle) return <CircleClosed />;
  // a link that is shut for now (a land design's planting day was called off) gets the kind closed page, with the way back
  if (trouble === "closed") return <Fallback status="closed" />;
  return <EnterHelp trouble={trouble === "none" ? null : trouble} />;
}
