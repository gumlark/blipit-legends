import "fake-indexeddb/auto";

import {
  type ArmForm,
  armFormOf,
  FORCED_THROWS,
  type ForcedThrowName,
  forcedThrowOf,
} from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { FORCED } from "@blipit/scene3d/motion/forcedThrows";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { State } from "@feat/gameplay/context/gameStateTypes";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import {
  type PitchCall,
  type PracticeGame,
  practiceGame,
} from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { followOn } from "./followOn";
import { type LivePitch, showPitch, showSwing } from "./livePitch";
import { chooseCall } from "./pitches";
import { pitchWords } from "./words";

const NAME = "forces-fastball";
const CURVE = "forces-curveball";
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

let physics: Awaited<ReturnType<typeof loadGamePhysics>>;
let game: PracticeGame;
let lefty: PracticeGame;
beforeAll(async () => {
  physics = await loadGamePhysics();
  const view = startEngineGame().view();
  game = practiceGame(view, 7, physics);
  const starter = view.rosterPitchers[1][view.activePitcherIdx[1]]!;
  const [visitors, hosts] = view.handednessByTeam;
  const turned = { ...hosts, [starter]: "L" as const };
  lefty = practiceGame({ ...view, handednessByTeam: [visitors, turned] }, 7, physics);
});
interface Thrown {
  x?: number;
  by?: PracticeGame;
  name?: ForcedThrowName;
}
const thrown = (number: number, { x = 0.4, by = game, name = NAME }: Thrown = {}) =>
  by.pitch(number, { kind: FORCED_THROWS[name].kind, target: { x, y: 0 }, forced: name });

const pitcherOf = ({ script }: LivePitch) => script.actors.find(({ role }) => role === "P")!;
const jointsAt = (pitch: LivePitch, t: number): Vec3[] => {
  const { root, scale, pose } = sampleActor(pitcherOf(pitch), t);
  return Object.values(jointsOf(pose)).map((at) => toWorld(root, scale, at));
};

/** Somebody who throws this way. */
const nameOf = (form: ArmForm): string => {
  for (let i = 0; ; i++) if (armFormOf(`p${i}`) === form) return `p${i}`;
};

describe("the pitch that muscles and fingers throw", () => {
  const names = Object.keys(FORCED_THROWS) as ForcedThrowName[];
  it.each(names)("is the same in the engine and in the picture: %s", (name) => {
    const { at, velocity, spin } = FORCED_THROWS[name];
    expect(FORCED[name].release).toEqual({ at, velocity, spin });
  });

  it.each([
    ["R", NAME],
    ["L", NAME],
    ["R", CURVE],
    ["L", CURVE],
  ] as const)("leaves the %s hand where it is, as the forces made it: %s", (hand, name) => {
    const pitch = thrown(1, { by: hand === "L" ? lefty : game, name });
    const { velocity, spin } = FORCED_THROWS[name];
    const { flight } = pitch;
    const live = showPitch(pitch.answer({ swing: false }));
    const { release, script } = live;
    expect(pitcherOf(live).throws).toBe(hand);
    const before = sampleBall(script, release - 1e-4)!;
    expect(apart(before, flight.release!)).toBeLessThan(0.02);
    const speed = apart(sampleBall(script, release - 0.001)!, sampleBall(script, release - 0.002)!);
    expect(speed * 1000).toBeGreaterThan(flight.speed * 0.9);
    // As much faster or slower as his own arm is, in speed and spin alike.
    const pace = flight.speed / Math.hypot(...velocity);
    expect(Math.abs(pace - 1)).toBeLessThan(0.12);
    expect(Math.hypot(...flight.spin!) / Math.hypot(...spin)).toBeCloseTo(pace, 2);
    expect(pitcherOf(live).forced!.pace).toBeCloseTo(pace, 2);
    // It goes on the way the hand was moving, so the body faces the way it was worked out.
    const [a, b, c] = [-2e-3, -1e-4, 2e-3].map((off) => sampleBall(script, release + off)!);
    const bends =
      Math.atan2(b![0] - a![0], b![2] - a![2]) - Math.atan2(c![0] - b![0], c![2] - b![2]);
    expect(Math.abs(bends)).toBeLessThan(0.05);
  });

  it.each([
    ["the first pitch", "R", null],
    ["one after another", "R", 0.6],
    ["the first pitch", "L", null],
    ["one after another", "L", 0.6],
  ] as const)("joins windup and finish without a jump, as %s, %s", (_, hand, watched) => {
    const by = hand === "L" ? lefty : game;
    const first = showPitch(thrown(1, { x: -0.5, by }).answer({ swing: false }));
    const next = showPitch(thrown(2, { by, name: CURVE }).answer({ swing: false }));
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

  it("comes harder from a pitcher with more velocity, and where he aims it, high or low", () => {
    const view = startEngineGame().view();
    const starter = view.rosterPitchers[1][view.activePitcherIdx[1]]!;
    const rated = (velocity: number) => {
      const [visitors, hosts] = view.playerOverrides;
      const stats = { ...hosts[starter]?.stats, velocity };
      const own = { ...hosts, [starter]: { ...hosts[starter], stats } };
      return practiceGame({ ...view, playerOverrides: [visitors, own] }, 7, physics);
    };
    const at = (by: PracticeGame, y: number) =>
      by.pitch(4, { kind: "fastball", target: { x: 0, y }, forced: NAME }).flight;
    const [soft, hard] = [rated(20), rated(95)];
    expect(at(hard, 0).speed).toBeGreaterThan(at(soft, 0).speed * 1.03);
    expect(at(hard, 0.7).position![1] - at(hard, -0.7).position![1]).toBeGreaterThan(0.3);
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
    const kinds = ["fastball", "slider", "curveball"] as const;
    const calls = (family: "mix" | "forces" | "breaking", pitcher = nameOf("three-quarter")) =>
      Array.from({ length: 60 }, (_, number) =>
        chooseCall({ seed: 3, number, kinds, pitcher, family, level: 0 }),
      );
    const some = calls("mix").filter(({ forced }) => forced).length;
    expect(some).toBeGreaterThan(5);
    expect(some).toBeLessThan(30);
    expect(new Set(calls("forces").map(({ forced }) => forced))).toEqual(new Set([NAME, CURVE]));
    const low = calls("forces", nameOf("sidearm")).map(({ forced }) => forced);
    expect(new Set(low)).toEqual(new Set(["forces-sidearm-fastball"]));
    const fits = ({ kind, forced }: PitchCall) => !forced || FORCED_THROWS[forced].kind === kind;
    expect([...calls("mix"), ...calls("breaking")].every(fits)).toBe(true);
    expect(pitchWords(thrown(1).answer({ swing: false }))).toMatch(
      /^Real throw: Fastball, 9\d mph$/,
    );
    expect(pitchWords(thrown(1, { name: CURVE }).answer({ swing: false }))).toMatch(
      /^Real throw: Curveball, (7|8)\d mph$/,
    );
  });
});
