/*
 * /w: where a wedding link lands. The link is /w#<key>. The part after the #
 * never reaches the server in an address, so this page reads it, trades it
 * once for a session cookie (POST /api/w/open), and moves on to the wedding.
 * A partner's key is then dropped from the address bar. A guest or an elder
 * keeps theirs, so the same link opened again in another browser still works.
 * With no key at all, lane F's EnterHelp shows how to get back in. A key
 * the server says is shut for now ("closed") gets the closed page.
 *
 * This page is kept light on purpose: it imports only what it needs to send
 * the key, so the request leaves at once, and the wedding's own page and its
 * first stage are fetched while the answer is on its way.
 */

import { lazy, Suspense, useEffect, useState } from "react";
import { useLocation } from "wouter";
import { firstViews, keyFromHash, weddingApi, type Trouble } from "@/components/wedding/api";
import { linkRole, rememberLink } from "@/components/wedding/journey/linkMemory";
import { landingStage } from "@/components/wedding/journey/welcome";
import { Page } from "@/components/wedding/kit/Page";
import { useTitle } from "@/components/wedding/kit/useTitle";
import { preloadStage } from "./registry";
import "@/styles/wedding.css";

const EnterHelp = lazy(() => import("@/components/wedding/journey/EnterHelp"));
const CircleClosed = lazy(() => import("@/components/wedding/journey/EnterHelp").then((m) => ({ default: m.CircleClosed })));
const Fallback = lazy(() => import("@/components/wedding/journey/Shell").then((m) => ({ default: m.Fallback })));
const loadWedding = () => import("./Wedding");

/** The same quiet screen the wedding shows while it opens. */
function Opening() {
  useTitle("Opening your Space of Love");
  return (
    <div className="wr pt-16" role="status">
      <Page title="Opening your Space of Love" lead="One moment." />
    </div>
  );
}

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
    const opening = weddingApi.open(how);
    // while the key is being traded, fetch the page the wedding is drawn in
    void loadWedding();
    void opening.then((r) => {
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

  if (trouble === null) return <Opening />;
  return (
    <Suspense fallback={<Opening />}>
      {circle ? (
        <CircleClosed />
      ) : trouble === "closed" ? (
        // a link that is shut for now (a land design's planting day was called off) gets the kind closed page, with the way back
        <Fallback status="closed" />
      ) : (
        <EnterHelp trouble={trouble === "none" ? null : trouble} />
      )}
    </Suspense>
  );
}
