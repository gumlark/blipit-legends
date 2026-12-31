import type { PlayEvent } from "@feat/gameplay/context/index";
import { beforeAll, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import type { Highlight } from "./bestPlays";
import { pickHighlights, playOfTheGame, rememberPlays } from "./bestPlays";
import { buildPlayOfTheGame, buildReel } from "./buildReel";

const games: { events: PlayEvent[]; plays: readonly Highlight[]; picked: Highlight[] }[] = [];
const play = async (seed: number): Promise<void> => {
  const events = await playEngineGame(seed);
  const plays = rememberPlays([], events);
  games.push({ events, plays, picked: pickHighlights(plays) });
};
// One at a time, so that each has the time of a hook to itself.
beforeAll(() => play(1));
beforeAll(() => play(2));
beforeAll(() => play(3));

const leadOf = (score: readonly number[], team: 0 | 1) => score[team] - score[1 - team];

it("offers five to eight plays of a real game, and the last out or hit", () => {
  for (const { picked } of games) {
    expect(picked.length).toBeGreaterThanOrEqual(5);
    expect(picked.length).toBeLessThanOrEqual(8);
    expect(picked.at(-1)!.endsGame).toBe(true);
  }
});

it("shows no play without a run in place of one that tied the game or took the lead", () => {
  for (const { plays, picked } of games) {
    const leftOut = plays.filter((play) => {
      const { before, after, battingTeam: team, runs } = play;
      const [was, is] = [leadOf(before.score, team), leadOf(after.score, team)];
      const turning = runs > 0 && ((was < 0 && is >= 0) || (was === 0 && is > 0));
      return turning && !picked.includes(play);
    });
    if (leftOut.length)
      expect(picked.filter(({ runs, endsGame }) => !runs && !endsGame)).toEqual([]);
  }
});

it("takes little over two minutes for a reel, and half a minute for the play of the game", () => {
  const [{ events, plays }] = games;
  const seconds = buildReel(plays).reduce((sum, { from, to }) => sum + to - from, 0);
  expect(seconds).toBeGreaterThan(25);
  expect(seconds).toBeLessThan(150);

  const [last, best] = [events.at(-1)!, { plays, partial: false }];
  const [clip] = buildPlayOfTheGame(best, last);
  expect(clip.script.event).toBe(playOfTheGame(best, last));
  expect(clip.to - clip.from).toBeLessThan(30);
});
