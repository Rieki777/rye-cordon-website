// @vitest-environment jsdom
// QA M10: the lane leads the drop page, big, with chips to change it and a
// line that an order makes only its own lane's pieces; the first order asks.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { LanePick, laneNote, needsLaneTap } from "./LanePick.tsx";

afterEach(cleanup);

const LANES = [
  { id: "divine-union", label: "Divine Union", defaults: { shorts: true, longform: false, rush: false } },
  { id: "regen-civics", label: "Regen Civics", defaults: { shorts: true, longform: true, rush: false } },
];

test("the lane is said big and first, with the note and the chips", () => {
  const onPick = vi.fn();
  const { container } = render(<LanePick lanes={LANES} lane="divine-union" ask={false} onPick={onPick} />);
  expect(container.querySelector(".lane-now")?.textContent).toBe("Divine Union");
  expect(container.firstElementChild?.firstElementChild?.textContent).toBe("This order is for");
  expect(screen.getByText(laneNote("Divine Union"))).toBeTruthy();
  expect(laneNote("Divine Union")).toBe("Divine Union orders make only Divine Union pieces.");
  fireEvent.click(screen.getByRole("radio", { name: "Regen Civics" }));
  expect(onPick).toHaveBeenCalledWith(LANES[1]);
});

test("the first order asks for a tap before Send", () => {
  render(<LanePick lanes={LANES} lane="divine-union" ask onPick={() => undefined} />);
  expect(screen.getByText("Which lane is this order for?")).toBeTruthy();
  expect(needsLaneTap(true, false)).toBe(true);
  expect(needsLaneTap(true, true)).toBe(false);
  expect(needsLaneTap(false, false)).toBe(false);
});
