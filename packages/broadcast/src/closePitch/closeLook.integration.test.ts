import { expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { closeLookOf } from "./closeLook";

it("finds some of a game's pitches close, and shows fewer still again", async () => {
  const events = (await Promise.all([3, 4].map(playEngineGame))).flat();
  const pitches = events.filter(({ kind }) => kind === "pitch");
  const looks = pitches.map(closeLookOf).filter((look) => look !== null);
  const replays = looks.filter(({ level }) => level === "breakdown");
  // Two games.
  expect(looks.length).toBeGreaterThan(40);
  expect(looks.length).toBeLessThan(pitches.length / 4);
  expect(replays.length).toBeGreaterThan(12);
  expect(replays.length).toBeLessThan(50);
});
