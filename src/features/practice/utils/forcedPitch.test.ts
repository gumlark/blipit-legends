import "fake-indexeddb/auto";

import { FORCED_THROWS } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { FORCED } from "@blipit/scene3d/motion/forcedThrows";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { followOn } from "./followOn";
import { type LivePitch, showPitch, showSwing } from "./livePitch";
import { chooseCall } from "./pitches";
import { pitchWords } from "./words";

const NAME = "forces-fastball";
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

let game: PracticeGame;
beforeAll(async () => {
  game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
});
const thrown = (number: number, x = 0.4) =>
  game.pitch(number, { kind: "fastball", target: { x, y: 0 }, forced: NAME });

const pitcherOf = ({ script }: LivePitch) => script.actors.find(({ role }) => role === "P")!;
const jointsAt = (pitch: LivePitch, t: number): Vec3[] => {
  const { root, scale, pose } = sampleActor(pitcherOf(pitch), t);
  return Object.values(jointsOf(pose)).map((at) => toWorld(root, scale, at));
};

describe("the pitch that muscles and fingers throw", () => {
  it("is the same throw in the engine and in the picture", () => {
    const { at, velocity, spin } = FORCED_THROWS[NAME];
    expect(FORCED[NAME].release).toEqual({ at, velocity, spin });
  });

  it("leaves the hand where it is, as fast and turning as the forces made it", () => {
    const pitch = thrown(1);
    const { flight } = pitch;
    const live = showPitch(pitch.answer({ swing: false }));
    const { release, script } = live;
    const before = sampleBall(script, release - 1e-4)!;
    expect(apart(before, flight.release!)).toBeLessThan(0.02);
    const speed = apart(sampleBall(script, release - 0.001)!, sampleBall(script, release - 0.002)!);
    expect(speed * 1000).toBeGreaterThan(flight.speed * 0.9);
    expect(flight.speed * 2.237).toBeCloseTo(86, 0);
    expect((Math.hypot(...flight.spin!) * 30) / Math.PI).toBeCloseTo(1808, -1);
    expect(flight.spot.x).toBe(0.4);
  });

  it.each([
    ["the first pitch", null],
    ["one after another", 0.6],
  ] as const)("joins the windup and the finish without a jump, as %s", (_, watched) => {
    const first = showPitch(thrown(1, -0.5).answer({ swing: false }));
    const next = showPitch(thrown(2).answer({ swing: false }));
    const left = watched === null ? null : { script: first.script, time: first.plate + watched };
    const { pitch, begins } = followOn(next, left);
    const frame = 1 / 60;
    for (let t = begins; t < pitch.plate + 1; t += frame) {
      const [now, then] = [jointsAt(pitch, t), jointsAt(pitch, t + frame)];
      const most = Math.max(...now.map((at, i) => apart(at, then[i]!)));
      const off = t - pitch.release;
      expect(most / frame, `${off.toFixed(2)} s from letting go`).toBeLessThan(
        Math.abs(off) < 0.1 ? 45 : 25,
      );
    }
  });

  it("moves along with the pitcher when somebody swings late", () => {
    const pitch = thrown(3);
    const { arrives, spot } = pitch.flight;
    const before = showPitch(pitch.answer({ swing: false }));
    const event = pitch.answer({ swing: true, at: arrives, aim: spot });
    const swings = before.release + arrives;
    const after = showSwing(before, event, { now: swings + 0.02, swings });
    expect(after.back).toBeGreaterThan(0);
    expect(pitcherOf(after).forced!.t).toBeCloseTo(pitcherOf(before).forced!.t - after.back);
  });

  it("comes now and then among the others, always when it is asked for, and by its own name", () => {
    const kinds = ["fastball", "slider"] as const;
    const calls = (family: "mix" | "forces" | "breaking") =>
      Array.from({ length: 60 }, (_, number) =>
        chooseCall({ seed: 3, number, kinds, family, level: 0 }),
      );
    const some = calls("mix").filter(({ forced }) => forced).length;
    expect(some).toBeGreaterThan(5);
    expect(some).toBeLessThan(25);
    expect(calls("forces").every(({ forced }) => forced === NAME)).toBe(true);
    expect(calls("breaking").some(({ forced }) => forced)).toBe(false);
    expect(pitchWords(thrown(1).answer({ swing: false }))).toBe("Real throw: Fastball, 86 mph");
  });
});
