import { createProgramme } from "@blipit/scene3d/renderer/ballpark/screenShow";
import type { TeamLook } from "@blipit/scene3d/renderer/types";
import { expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { scoreboardFeed } from "./boardStats";

const LOOKS = ["AWY", "HOM"].map((abbreviation, i) => ({
  primary: "#123456",
  secondary: "#ffffff",
  home: i === 1,
  abbreviation,
})) as [TeamLook, TeamLook];
const ABOUT = { game: "abc", pacing: "realistic" } as const;

const sum = (numbers: readonly number[]): number => numbers.reduce((a, b) => a + b, 0);

it("adds up after every play, and turns from the page between innings for the first pitch", async () => {
  const programme = createProgramme();
  let breaks = 0;
  for (const [i, { kind, before, after }] of (await playEngineGame(3)).entries()) {
    const feed = scoreboardFeed(after, LOOKS, ABOUT);
    const { stats, score, inning } = feed;
    expect(stats!.runs.map(sum)).toEqual(score);
    expect(Math.max(...stats!.runs.map((line) => line.length))).toBeLessThanOrEqual(inning);
    for (const team of [0, 1] as const)
      expect(stats!.hits[team]).toBeGreaterThanOrEqual(stats!.homers[team]);

    if (i === 0) programme.follow(scoreboardFeed(before, LOOKS, ABOUT), 0);
    programme.follow(feed, (i + 1) * 20);
    const turned = before.inning !== after.inning || before.atBat !== after.atBat;
    const { kind: page } = programme.at((i + 1) * 20 + 15).page;
    const between = ["break", "show", "commercial"].includes(page);
    if (between) breaks++;
    if (kind === "pitch" && !turned) expect(between, `play ${i}`).toBe(false);
  }
  expect(programme.at(1e6).page.kind).toBe("final");
  expect(breaks).toBeGreaterThan(10);
});
