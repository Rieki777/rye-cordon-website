/*
 * Fix-S (QA2-05): the contact form's old server door is gone: no page called
 * it, and it mailed Rye on every call with no limit.
 */

import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

const { notifyOwner } = vi.hoisted(() => ({ notifyOwner: vi.fn().mockResolvedValue(true) }));
vi.mock("./_core/notification", () => ({ notifyOwner }));

describe("contact.submit", () => {
  it("is no longer a door: nothing answers it and nothing is mailed", async () => {
    expect(Object.keys(appRouter._def.procedures).filter((p) => p.startsWith("contact."))).toEqual([]);
    const ctx = { user: null, req: { protocol: "https", headers: {}, ip: "10.1.0.1" }, res: { clearCookie: vi.fn() } } as unknown as TrpcContext;
    const caller = appRouter.createCaller(ctx) as unknown as { contact: { submit: (x: unknown) => Promise<unknown> } };
    await expect(caller.contact.submit({ name: "x", email: "x@example.com", inquiryType: "other", message: "a long enough message" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(notifyOwner).not.toHaveBeenCalled();
  });
});
