export const ENV = {
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  resendApiKey: process.env.RESEND_API_KEY ?? "",
  ownerEmail: process.env.OWNER_EMAIL ?? "rieki@pm.me",
  emailFrom: process.env.EMAIL_FROM ?? "multiplayer.earth <noreply@regencivics.earth>",
  /** lane 6b: the written reading. Never logged, never sent to a browser (server/wedding/reading.ts). */
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  readingModel: process.env.READING_MODEL ?? "",
  /** answer readings from a canned text, for the end to end check; refused on a live server (reading.ts) */
  readingFake: process.env.READING_FAKE === "1",
};
