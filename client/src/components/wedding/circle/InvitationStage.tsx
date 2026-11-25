/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What a household sees when it opens its link: the couple's praise in
 * their own hand, the day, how the wedding works, a quiet wish, a small map
 * of the land and the way into the circle. An open guest gets the same page
 * without the praise and the wish, with a warm welcome instead.
 */

import { Button, Card, Eyebrow, Notice } from "@/components/wedding/kit";
import LandMap, { MapFrame } from "@/components/wedding/map";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { INVITE } from "@shared/wedding/copy";
import { leftToClaim, spotNumbers } from "@shared/wedding/land";
import { coupleTitle } from "@shared/wedding/terms";
import { claimedForMap, dateWords, OFFER_FLAG, timeWords } from "./helpers";
import { Plain } from "./ui";


export default function InvitationStage() {
  const { view } = useWedding();
  const { href, go } = useStage();
  const couple = coupleTitle(view.plan);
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
      <picture>
        <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
        <img
          src="/images/paintings/golden-mobile.webp"
          alt=""
          width={800}
          height={200}
          loading="eager"
          decoding="async"
          style={{ display: "block", width: "100%", height: 160, objectFit: "cover", objectPosition: "50% 12%", borderRadius: 10 }}
        />
      </picture>

      <div className="mt-5 flex flex-col gap-4">
        <Eyebrow className="!m-0">{hh ? `For ${hh.name}` : `From ${couple}`}</Eyebrow>

        {hh ? (
          <>
            <p className="m-0" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.9rem", lineHeight: 1.18, color: "var(--wr-ink)" }}>
              <span>{INVITE.cameToTell} </span>
              <Plain>{hh.praise}</Plain>
            </p>
            <p className="m-0 text-right" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.5rem", lineHeight: 1.1, color: "var(--wr-river-deep)" }}>
              {couple}
            </p>
          </>
        ) : (
          <p className="m-0" style={{ fontFamily: "var(--wr-hand)", fontSize: "1.8rem", lineHeight: 1.2 }}>
            {INVITE.welcome}
          </p>
        )}

        <h1 className="wr-title m-0 mt-1" style={{ fontSize: "clamp(1.7rem, 7vw, 2.2rem)" }}>
          {INVITE.married}
        </h1>
        {date ? (
          <p className="m-0">
            <b>{date}</b>
            {time ? `, at ${time}` : ""}
            {view.day.placeName ? <span className="block">{view.day.placeName}</span> : null}
            <span className="block">We welcome you to come.</span>
          </p>
        ) : (
          <p className="m-0">
            <b>The day is not set yet.</b>
            {view.day.placeName ? <span className="block">{view.day.placeName}</span> : null}
            <span className="block">We will tell you as soon as it is.</span>
          </p>
        )}

        <p className="m-0">{INVITE.how}</p>

        {wishOpen && wish ? (
          <Card as="section" tone="gold" aria-labelledby="wish-h" style={{ borderWidth: 1.5 }}>
            <Eyebrow className="!m-0">
              <span id="wish-h">{INVITE.wish}</span>
            </Eyebrow>
            <p className="m-0 mt-1 text-xl font-semibold">
              {wish.label}
              {spots[wish.id] !== undefined ? ` · spot ${spots[wish.id]}` : ""}
            </p>
            <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
              If your heart says something else, bring that.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
              <Button href={href("circle", wish.id)} className="w-full">
                We will bring it
              </Button>
              <Button variant="outline" className="w-full" onClick={somethingElse}>
                Something else
              </Button>
            </div>
          </Card>
        ) : mineOfWish && wish ? (
          <Notice tone="good" title="Your gift is chosen">
            You are bringing {wish.label}
            {spots[wish.id] !== undefined ? `, and at dawn you will stand on spot ${spots[wish.id]}` : ""}. Thank you.{" "}
            <a href={href("circle", wish.id)} style={{ color: "var(--wr-forest)", textDecoration: "underline" }}>
              See it
            </a>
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
              label="The couple's land from above. Glowing spots carry the names of guests who have already chosen a gift."
            />
          </MapFrame>
          <div className="wr-btnrow">
            <Button href={href("circle")} size="large" variant={wishOpen ? "outline" : "solid"}>
              See the whole land
            </Button>
          </div>
        </section>

        <p className="m-0 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          {INVITE.noMoney}
        </p>
      </div>
    </div>
  );
}

