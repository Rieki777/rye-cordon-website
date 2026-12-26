/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What a household sees when it opens its link: the couple's praise in
 * their own hand, the day, whether they will be there, how the wedding works,
 * a quiet wish, a small map of the land and the way into the circle. An open
 * guest gets the same page without the praise, the question and the wish, with
 * a warm welcome instead.
 */

import { useState } from "react";
import { Link } from "wouter";
import { Button, Card, Eyebrow, NewTab, Notice } from "@/components/wedding/kit";
import LandMap, { MapFrame } from "@/components/wedding/map";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { INVITE } from "@shared/wedding/copy";
import { leftToClaim, spotNumbers } from "@shared/wedding/land";
import { dayWords, walkToSpot } from "@shared/wedding/dayWords";
import { fitOfLand, mapsLinkAt } from "@shared/wedding/walk";
import { CALENDAR_FILE, calendarFile, calendarTitle, saveCalendarFile } from "./calendar";
import { InvitationReply } from "./Coming";
import { cap, claimedForMap, dateWords, OFFER_FLAG, timeWords } from "./helpers";
import { Plain } from "./ui";

export default function InvitationStage() {
  const { view } = useWedding();
  const { href, go } = useStage();
  const w = dayWords(view.plan);
  const couple = w.host;
  const hh = view.circle.households.find((h) => h.id === view.householdId) ?? (view.role === "household" ? view.circle.households[0] : undefined);
  const items = view.plan.items;
  const claims = view.circle.claims;
  const spots = spotNumbers(view.plan, view.day);
  const wish = hh?.wishItemId ? items.find((i) => i.id === hh.wishItemId && i.gift.open) : undefined;
  const mineOfWish = wish ? claims.find((cl) => cl.itemId === wish.id && cl.mine) : undefined;
  const wishOpen = wish ? leftToClaim(wish, claims) > 0 && !mineOfWish : false;
  const date = dateWords(view.day.date);
  const time = timeWords(view.day.time);
  const claimed = claimedForMap(items, claims);
  // once the day is done there is nothing left to put in a calendar
  const calendar = view.day.phase === "done" ? null : calendarFile(view.day, calendarTitle(w, !!view.plan.couple.together));
  const [asked, setAsked] = useState(false);
  const gate = mapsLinkAt(fitOfLand(view.plan.land.fit), view.plan.land.gate);

  const somethingElse = () => {
    try {
      window.sessionStorage.setItem(OFFER_FLAG, "1");
    } catch {
      /* the circle opens at its top instead */
    }
    go("circle");
  };

  return (
    <div className="wr wr-page" style={{ paddingTop: 16 }}>
      {/* a phone shows a strip of the painting it already has; a wider screen gets the dawn and the city cut whole from the
          large one, as wide as the letter under it */}
      <picture>
        <source media="(min-width: 768px)" srcSet="/images/paintings/golden-dawn.avif" type="image/avif" width={1440} height={568} />
        <source media="(min-width: 768px)" srcSet="/images/paintings/golden-dawn.webp" type="image/webp" width={1440} height={568} />
        <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
        <img
          src="/images/paintings/golden-mobile.webp"
          alt=""
          width={720}
          height={2747}
          loading="eager"
          decoding="async"
          className="block h-40 w-full max-w-[760px] rounded-[10px] object-cover object-[50%_12%] md:h-[clamp(160px,30vw,300px)] md:object-center"
        />
      </picture>

      <div className="mt-5 flex flex-col gap-4">
        <Eyebrow className="!m-0">{hh ? `For ${hh.name}` : `From ${couple}`}</Eyebrow>

        {hh ? (
          <>
            <p className="m-0" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.9rem", lineHeight: 1.18, color: "var(--wr-ink)" }}>
              <span>{w.invite.cameToTell} </span>
              <Plain>{hh.praise}</Plain>
            </p>
            <p className="m-0 text-right" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.5rem", lineHeight: 1.1, color: "var(--wr-river-deep)" }}>
              {couple}
            </p>
          </>
        ) : (
          <p className="m-0" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.8rem", lineHeight: 1.2 }}>
            {w.invite.welcome}
          </p>
        )}

        <h1 className="wr-title m-0 mt-1" style={{ fontSize: "clamp(1.7rem, 7vw, 2.2rem)" }}>
          {w.invitation.heading}
        </h1>
        {date ? (
          <p className="m-0">
            <b>{date}</b>
            {time ? `, at ${time}` : ""}
            {view.day.placeName ? <span className="block">{view.day.placeName}</span> : null}
            <span className="block">{w.invite.comeOn}</span>
            {calendar || gate ? (
              <span className="-ml-2.5 flex flex-wrap gap-x-3 print:hidden">
                {calendar ? (
                  <Button variant="quiet" 
                    onClick={() => {
                      saveCalendarFile(calendar);
                      setAsked(true);
                    }}
                  >
                    Add it to my calendar
                  </Button>
                ) : null}
                {gate ? (
                  <Button variant="quiet" href={gate} target="_blank" rel="noopener noreferrer">
                    How to find the gate
                    <NewTab />
                  </Button>
                ) : null}
              </span>
            ) : null}
            {/* a browser never says whether it kept the file, and one inside a chat app may not, so this promises neither */}
            {calendar ? (
              <span role="status" className="block text-[0.95rem] print:hidden" style={{ color: "var(--wr-soft)" }}>
                {asked ? `It comes as a small file, ${CALENDAR_FILE}. Open it to add the day. If no file came, open this invitation in your own browser and try there.` : ""}
              </span>
            ) : null}
          </p>
        ) : (
          <p className="m-0">
            <b>The day is not set yet.</b>
            {view.day.placeName ? <span className="block">{view.day.placeName}</span> : null}
            <span className="block">{w.invite.tellYou}</span>
          </p>
        )}

        {/* the one question, before any gift. An open guest is not asked: that link is one for many people (coming.ts) */}
        {hh && view.role === "household" ? <InvitationReply household={hh} /> : null}

        <p className="m-0">{INVITE.how}</p>

        {wishOpen && wish ? (
          <Card as="section" tone="gold" aria-labelledby="wish-h" style={{ borderWidth: 1.5 }}>
            <Eyebrow className="!m-0">
              <span id="wish-h">{INVITE.wish}</span>
            </Eyebrow>
            <p className="m-0 mt-1 text-xl font-semibold">
              {cap(wish.label)}
              {spots[wish.id] !== undefined ? ` · spot ${spots[wish.id]}` : ""}
            </p>
            <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
              If your heart says something else, bring that.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 print:hidden">
              <Button href={href("circle", wish.id)} className="w-full">
                We will bring it
              </Button>
              <Button variant="outline" className="w-full" onClick={somethingElse}>
                Something else
              </Button>
            </div>
          </Card>
        ) : mineOfWish?.pending && wish ? (
          <Notice tone="ask" title={w.bring.waitingAnswer}>
            You have asked to bring {wish.label}.{" "}
            <Link href={href("circle", wish.id)} style={{ color: "var(--wr-forest)", textDecoration: "underline" }}>
              See it
            </Link>
          </Notice>
        ) : mineOfWish && wish ? (
          <Notice tone="good" title={w.bring.chosen}>
            You are bringing {wish.label}. Thank you.{spots[wish.id] !== undefined ? ` ${walkToSpot(w.dawn, spots[wish.id])}` : ""}{" "}
            <Link href={href("circle", wish.id)} style={{ color: "var(--wr-forest)", textDecoration: "underline" }}>
              See it
            </Link>
          </Notice>
        ) : null}

        <section aria-label="The land" className="mt-1">
          <MapFrame plan={view.plan}>
            <LandMap
              plan={view.plan}
              season="spring"
              years={5}
              spots={spots}
              claimed={claimed}
              calloutAction={(id) => (items.find((i) => i.id === id)?.gift.open ? { label: w.bring.open, run: () => go("circle", id) } : null)}
              label={w.invitation.mapLabel}
            />
          </MapFrame>
          <div className="wr-btnrow print:hidden">
            <Button href={href("circle")} size="large" variant={wishOpen ? "outline" : "solid"}>
              See the whole land
            </Button>
          </div>
        </section>

        <p className="m-0 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          {w.bring.noMoney}
        </p>
      </div>
    </div>
  );
}

