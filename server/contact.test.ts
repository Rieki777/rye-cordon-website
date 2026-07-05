import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// Mock the database and notification modules
vi.mock("./db", () => ({
  upsertUser: vi.fn(),
  getUserByOpenId: vi.fn(),
  createContactSubmission: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./_core/notification", () => ({
  notifyOwner: vi.fn().mockResolvedValue(true),
}));

function createPublicContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

describe("contact.submit", () => {
  it("accepts a valid village consulting inquiry", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.contact.submit({
      name: "Test User",
      email: "test@example.com",
      inquiryType: "village-consulting",
      message: "I'm interested in designing a regenerative village economy for our community project.",
      goals: "Build a thriving regenerative community",
      website: "https://example.com",
      budget: "$50,000+",
    });

    expect(result).toEqual({ success: true });
  });

  it("accepts a valid coaching inquiry with minimal fields", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.contact.submit({
      name: "Jane Doe",
      email: "jane@example.com",
      inquiryType: "one-on-one-coaching",
      message: "I want to transform my health and lifestyle completely.",
    });

    expect(result).toEqual({ success: true });
  });

  it("rejects submission with missing name", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.contact.submit({
        name: "",
        email: "test@example.com",
        inquiryType: "other",
        message: "This should fail because name is empty.",
      })
    ).rejects.toThrow();
  });

  it("rejects submission with invalid email", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.contact.submit({
        name: "Test",
        email: "not-an-email",
        inquiryType: "speaking",
        message: "This should fail because email is invalid.",
      })
    ).rejects.toThrow();
  });

  it("rejects submission with too short message", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.contact.submit({
        name: "Test",
        email: "test@example.com",
        inquiryType: "other",
        message: "Short",
      })
    ).rejects.toThrow();
  });

  it("rejects submission with invalid inquiry type", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.contact.submit({
        name: "Test",
        email: "test@example.com",
        inquiryType: "invalid-type" as any,
        message: "This should fail because inquiry type is invalid.",
      })
    ).rejects.toThrow();
  });
});
