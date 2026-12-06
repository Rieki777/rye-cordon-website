/*
 * Fix-S (QA2-05): the contact form's old server door is gone (no page called
 * it, and it mailed Rye on every call with no limit), and the newsletter is
 * limited per address, the way the voice quest is.
 */

import { describe, expect, it, vi } from "vitest";
import { appRouter, NEWSLETTER_PER_HOUR } from "./routers";
import type { TrpcContext } from "./_core/context";

vi.mock("./db", () => ({
  upsertUser: vi.fn(),
  getUserByOpenId: vi.fn(),
  createContactSubmission: vi.fn().mockResolvedValue(undefined),
  subscribeNewsletter: vi.fn().mockResolvedValue(undefined),
}));

const { notifyOwner } = vi.hoisted(() => ({ notifyOwner: vi.fn().mockResolvedValue(true) }));
vi.mock("./_core/notification", () => ({ notifyOwner }));

function ctxFrom(ip: string): TrpcContext {
  return {
    user: null,
    req: { protocol: "https", headers: {}, ip } as unknown as TrpcContext["req"],
    res: { clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}

describe("contact.submit", () => {
  it("is no longer a door: nothing answers it and nothing is mailed", async () => {
    expect(Object.keys(appRouter._def.procedures).filter((p) => p.startsWith("contact."))).toEqual([]);
    const caller = appRouter.createCaller(ctxFrom("10.1.0.1")) as unknown as { contact: { submit: (x: unknown) => Promise<unknown> } };
    await expect(caller.contact.submit({ name: "x", email: "x@example.com", inquiryType: "other", message: "a long enough message" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(notifyOwner).not.toHaveBeenCalled();
  });
});

describe("newsletter.subscribe", () => {
  it(`takes ${NEWSLETTER_PER_HOUR} sign ups an hour from one address, then refuses, and another address still signs up`, async () => {
    const one = appRouter.createCaller(ctxFrom("10.1.0.2"));
    for (let i = 0; i < NEWSLETTER_PER_HOUR; i++) {
      await expect(one.newsletter.subscribe({ email: `a${i}@example.com` })).resolves.toEqual({ success: true });
    }
    await expect(one.newsletter.subscribe({ email: "late@example.com" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    const two = appRouter.createCaller(ctxFrom("10.1.0.3"));
    await expect(two.newsletter.subscribe({ email: "b@example.com" })).resolves.toEqual({ success: true });
  });

  it("still refuses an address that is not an email", async () => {
    const caller = appRouter.createCaller(ctxFrom("10.1.0.4"));
    await expect(caller.newsletter.subscribe({ email: "not-an-email" })).rejects.toThrow();
  });
});
