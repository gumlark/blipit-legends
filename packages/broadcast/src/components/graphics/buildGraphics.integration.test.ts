import { expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { EMPTY_HISTORY } from "./atBatHistory";
import { buildGraphics } from "./buildGraphics";

it("gives every event of a whole game a small set of complete graphics", async () => {
  const events = await playEngineGame(3);
  // Pickoffs and steals are the rare ones.
  expect(new Set(events.map(({ kind }) => kind))).toEqual(
    new Set(["session", "pitch", "steal", "pickoff", "pitching_change"]),
  );
  for (const event of events) {
    const graphics = buildGraphics(event, EMPTY_HISTORY);
    expect(graphics.length).toBeGreaterThan(0);
    expect(graphics.length).toBeLessThanOrEqual(3);
    expect(graphics.filter((g) => g.detail === "" || g.title === "")).toEqual([]);
    expect(new Set(graphics.map((g) => g.id)).size).toBe(graphics.length);
    expect(JSON.stringify(graphics)).not.toMatch(/undefined|NaN|null at|\bmph\b/i);
  }
});
