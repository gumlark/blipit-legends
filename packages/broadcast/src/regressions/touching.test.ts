import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import { stageAfter } from "../timeline/stage";
import { type Touch, touchesIn } from "./touching.testHelper";

const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
/** Every so many plays of a game are looked at, besides its home runs and its last play. */
const EVERY = 25;

/**
 * Naftali: "I just want to make sure we don't have the clipping and things that shouldn't happen in
 * the live 3d picture". Whole games as users see them, with everybody in the picture.
 */
const touches: Touch[] = [];
let parties = 0;

beforeAll(async () => {
  const engine = await loadGameEngine();
  // The sixth game ends with a hit that brings the whole team out.
  for (const seed of [6, 37].map((n) => n + OTHER_GAMES)) {
    const game = startEngineGame(seed, {}, engine);
    const all: PlayEvent[] = [];
    while (!game.view().gameOver) {
      game.pitch();
      all.push(...game.events().filter(({ seq }) => seq > (all.at(-1)?.seq ?? 0)));
    }
    for (const [i, event] of all.entries()) {
      const party =
        ("result" in event && event.result === "homerun") ||
        ("endsGame" in event && event.endsGame === true);
      if (i === 0 || (!party && i % EVERY !== 0)) continue;
      await takeTurn();
      const look = { pacing: "realistic", movement: currentMovement } as const;
      const stage = stageAfter(buildPlayScript(all[i - 1], { stage: null, ...look }));
      touches.push(...touchesIn(buildPlayScript(event, { stage, ...look }), 1 / 10));
      if (party) parties += 1;
    }
  }
}, 300_000);

const told = (some: Touch[]): string[] =>
  some.map(
    ({ seq, at, who, motions, deepest, seconds }) =>
      `#${seq} at ${at.toFixed(1)}: ${who}, ${motions}, ${(deepest * 100).toFixed(0)} cm for ${seconds.toFixed(1)} s`,
  );
const sum = (some: Touch[]): number => some.reduce((all, { seconds }) => all + seconds, 0);

it("nobody runs into the outfield fence, not even after a home run", () => {
  expect(parties).toBeGreaterThan(3);
  expect(told(touches.filter(({ kind }) => kind === "fence"))).toEqual([]);
});

it("nobody's foot sinks into a base or into the ground", () => {
  const sunk = touches.filter(({ kind }) => kind === "base" || kind === "ground");
  expect(told(sunk.filter(({ motions }) => motions.endsWith("foot")))).toEqual([]);
});

it("neighbors on a bench don't sit with their arms in each other", () => {
  const sitting = touches.filter(({ motions }) => /^sit_\w+\+sit_/.test(motions));
  expect(told(sitting.filter(({ seconds, deepest }) => seconds > 1 && deepest > 0.05))).toEqual([]);
});

it("teammates celebrate round each other, not through each other", () => {
  // Arms may brush; a body that goes through another one shows.
  const through = touches.filter(
    ({ kind, who, motions, deepest }) =>
      kind === "people" && /mate/.test(who) && /hips|trunk|thigh/.test(motions) && deepest > 0.05,
  );
  expect(sum(through), told(through).join("\n")).toBeLessThan(2);
});
