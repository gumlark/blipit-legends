import type { BallPath } from "@blipit/engine";
import type { RecordedPitch } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";
import { samplePitch } from "./samples.testHelper";

/** A foul straight back and up, far enough to reach the net behind home plate. */
const path: BallPath = {
  startTick: 0,
  points: [
    [0, 0, 0.9, -0.5],
    [0.25 * TICKS, 0, 3, 8],
    [0.5 * TICKS, 0, 4.5, 16],
    [0.75 * TICKS, 0, 4.8, 24],
    [1.5 * TICKS, 0, 0, 34],
  ],
  lands: 1.5 * TICKS,
  leaves: null,
};
const spot = { x: 0, y: 0 };
const recorded: RecordedPitch = {
  flight: { kind: "fastball", speed: 40, arrives: 0.42, spot, seen: spot },
  call: "foul",
  swing: { swing: true, at: 0.42, aim: spot },
  launch: { speed: 38, angle: 14, spray: 180, after: 0 },
  path,
  track: null,
  steps: [],
};

it("lets a foul into the net behind home plate be heard once, and softly", () => {
  const { cues } = buildPlayScript(samplePitch("foul", { recorded }), {
    stage: null,
    pacing: "realistic",
  });
  const heard = cues.flatMap((cue) => (cue.kind === "sound" ? [cue] : []));
  const net = heard.find(({ sound }) => sound === "screen")!;
  expect(net).toBeDefined();
  const then = heard.filter(({ t }) => Math.abs(t - net.t) < 0.1).map(({ sound }) => sound);
  expect(then.filter((sound) => !sound.startsWith("glove_"))).toEqual(["screen"]);
  expect(net.gain).toBeLessThan(heard.find(({ sound }) => sound === "bat_foul")!.gain);
});
