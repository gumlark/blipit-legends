import type { PlayEvent } from "@feat/gameplay/context/index";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { type SampleName, samplePitch, samplePlay } from "./samples.testHelper";

/** A sample fly of the visitors as the last play of a game, which left the score at `score`. */
const lastBall = (name: SampleName, score: [number, number]): PlayEvent => {
  const { after } = samplePlay(name);
  return samplePitch(name, { endsGame: true, after: { ...after, score, gameOver: true } });
};

const sulks = (event: PlayEvent): boolean =>
  buildPlayScript(event, { stage: null, pacing: "realistic" })
    .actors.find(({ role }) => role === "batter")!
    .segments.some(({ motion }) => motion === "dejected");

it("lets the last out sink in, but not a fly ball that wins the game", () => {
  expect(sulks(lastBall("sacrificeFly", [4, 3]))).toBe(false);
  expect(sulks(lastBall("flyOut", [3, 5]))).toBe(true);
});
