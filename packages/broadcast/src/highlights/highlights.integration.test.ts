import type { PlayEvent } from "@feat/gameplay/context/index";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import type { Highlight } from "./bestPlays";
import { joinsPartway, pickHighlights, rememberPlays } from "./bestPlays";
import { buildReel } from "./buildReel";
import { describeHighlight, scorebugThen } from "./describe";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const SEEDS = [1, 7, 42, 99, 123, 2024, 31337, 5, 6, 8];
let games: PlayEvent[][];
/** Fed one play at a time, the way a game arrives. */
const remembered = (events: PlayEvent[]) =>
  events.reduce<readonly Highlight[]>((known, event) => rememberPlays(known, [event]), []);
beforeAll(() => {
  games = SEEDS.map((seed) => playGame(seed).events);
});

const leadOf = (score: readonly number[], team: 0 | 1) => score[team] - score[1 - team];

describe("choosing highlights in real games", () => {
  it("offers five to eight plays of every game, in order, ending with the last out or hit", () => {
    for (const events of games) {
      const picked = pickHighlights(remembered(events));
      expect(picked.length).toBeGreaterThanOrEqual(5);
      expect(picked.length).toBeLessThanOrEqual(8);
      expect(picked.map(({ seq }) => seq)).toEqual(
        picked.map(({ seq }) => seq).sort((a, b) => a - b),
      );
      expect(picked[picked.length - 1].endsGame).toBe(true);
      expect(new Set(picked).size).toBe(picked.length);
    }
  });
});

describe("the reel", () => {
  it("shows each play from before the pitch until after its outcome, in little over two minutes", () => {
    for (const events of games) {
      const reel = buildReel(remembered(events));
      for (const { script, from, to, rate } of reel) {
        expect(from).toBeLessThan(script.highlight[0] + 0.001);
        expect(to).toBeGreaterThan(script.revealAt);
        expect(to).toBeLessThanOrEqual(script.duration);
        expect(rate).toBe(1);
        // No other picture flashes by before the pitch.
        expect(script.shots.filter(({ t }) => t > from && t <= script.highlight[0])).toEqual([]);
      }
      const seconds = reel.reduce((sum, { from, to }) => sum + to - from, 0);
      expect(seconds).toBeGreaterThan(25);
      expect(seconds).toBeLessThan(150);
    }
  });
});
