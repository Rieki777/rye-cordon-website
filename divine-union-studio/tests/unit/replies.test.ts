import { expect, test } from "vitest";
import { helpText } from "../../app/commands.ts";
import { captureHint, sizeRefusal } from "../../stations/01-capture/telegram.ts";
import { makeTestApp } from "../helpers/app.ts";
import { telegramConfig, testConfig } from "../helpers/config.ts";

const MB = 1024 * 1024;
const bigFileMode = testConfig(telegramConfig({ localServer: { apiId: 1, apiHash: "test-hash", stateDir: null } }));
const driveOnly = testConfig();
const neither = testConfig({ drive: null });

test("only the cloud Bot API's 20 MB cap refuses a file", () => {
  expect(sizeRefusal(bigFileMode, 1536 * MB)).toBeNull();
  expect(sizeRefusal(driveOnly, 20 * MB)).toBeNull();
  expect(sizeRefusal(driveOnly, null)).toBeNull();
  expect(sizeRefusal(driveOnly, 25 * MB)).toBe(
    "That file is 25 MB. Telegram bots can only fetch 20 MB, so drop this one in the Drive folder.",
  );
  expect(sizeRefusal(neither, 25 * MB)).toBe("That file is 25 MB. The bot can only fetch 20 MB until big-file mode is on.");
});

test("the help text says how to send big files in each setup", () => {
  expect(captureHint(bigFileMode)).toBe("Send videos as a file (paperclip, then File) to keep full quality. Up to 2 GB.");
  expect(captureHint(driveOnly)).toBe("Files over 20 MB go in the Drive folder.");
  expect(captureHint(neither)).toBe("Files over 20 MB need big-file mode.");
  expect(helpText(bigFileMode).split("\n")[0]).toBe(
    "Send video, voice notes, or text. Send videos as a file (paperclip, then File) to keep full quality. Up to 2 GB.",
  );
});

test("a photo gets the list of what the bot takes, with the hint for this setup", async () => {
  const t = await makeTestApp({ config: telegramConfig({ localServer: { apiId: 1, apiHash: "test-hash", stateDir: null } }) });
  try {
    await t.app.handle({ type: "unsupported", messageId: 5 });
    expect(t.messenger.texts()).toEqual([
      "I take video, voice notes, audio, and text. Send videos as a file (paperclip, then File) to keep full quality. Up to 2 GB.",
    ]);
  } finally {
    await t.cleanup();
  }
});
