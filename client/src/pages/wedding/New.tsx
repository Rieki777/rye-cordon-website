/*
 * PLACEHOLDER, replaced by lane F. /w/new: choosing each other, the first
 * screen of a new wedding.
 */

import { Page } from "@/components/wedding/kit";
import { STAGE_COPY } from "@shared/wedding/copy";
import "@/styles/wedding.css";

export default function New() {
  return <Page title={STAGE_COPY.story.title} lead={STAGE_COPY.story.lead} />;
}
