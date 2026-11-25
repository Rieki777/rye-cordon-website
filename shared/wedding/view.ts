/*
 * STUB, replaced by lane A. What each role is allowed to see.
 * The server sends only this, never the documents themselves.
 */

import type { Actor, Docs, View } from "./types";

export function viewFor(_docs: Docs, _actor: Actor): View {
  throw new Error("lane A");
}
