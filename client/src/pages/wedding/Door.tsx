/*
 * PLACEHOLDER, replaced by lane F. /games/wedding: the public door.
 */

import { Link } from "wouter";
import { Page } from "@/components/wedding/kit";
import { DOOR } from "@shared/wedding/copy";
import "@/styles/wedding.css";

export default function Door() {
  return (
    <Page eyebrow={DOOR.eyebrow} title={DOOR.title} lead={DOOR.lead}>
      <p>
        <Link href="/w/new">{DOOR.begin}</Link>
      </p>
      <p>
        <Link href="/games/wedding/sample">{DOOR.sample}</Link>
      </p>
    </Page>
  );
}
