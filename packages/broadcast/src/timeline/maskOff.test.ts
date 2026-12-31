import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import {
  fallenAt,
  handInRapier,
  headAt,
  isMask,
  looseGear,
} from "@blipit/scene3d/timeline/headgear";
import { handPoint, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { throwOffMask } from "./maskOff";
import type { PlayScript } from "./playScript";
import type { ScriptDraft } from "./scriptDraft";
import { type Stage, stageAfter } from "./stage";

/** Early in this game the catcher gets under a pop fly. */
const SEED = 13;
/** Early in this one a pitch gets away with a man on base. */
const WILD_SEED = 1;
const catcherOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "C")!;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The first play of a game in which he throws off his mask, on a hit or not, and the next one. */
const firstThrown = (seed: number, onHit: boolean) => {
  const game = startEngineGame(seed);
  let stage: Stage | null = null;
  let last = 0;
  let thrown: PlayScript | undefined;
  while (!game.view().gameOver) {
    game.pitch();
    for (const event of game.events().filter(({ seq }) => seq > last)) {
      last = event.seq;
      const script = buildPlayScript(event, { stage, pacing: "realistic" });
      if (thrown) {
        const hurried = buildPlayScript(event, { stage, pacing: "fast" });
        return { thrown, next: script, hurried };
      }
      if (catcherOf(script)?.headgear?.thrown && Boolean(script.hit) === onHit) thrown = script;
      stage = stageAfter(script);
    }
  }
  throw new Error(`Nobody threw off his mask in game ${seed}`);
};

let pop: PlayScript;
let next: PlayScript;
let hurried: PlayScript;
beforeAll(async () => {
  await RAPIER.init();
  handInRapier(RAPIER);
  ({ thrown: pop, next, hurried } = firstThrown(SEED, true));
}, 60_000);

/** The mask never jumps and never sinks into the ground. */
const expectWhole = (script: PlayScript, from: number, until: number) => {
  const track = catcherOf(script);
  for (let t = from; t < until; t += 0.01) {
    const [a, b] = [looseGear(track, t)!, looseGear(track, t + 0.01)!];
    // Flung by a man who turns and runs, 15 m/s at most.
    expect(apart(a.at, b.at), `at ${t.toFixed(2)}`).toBeLessThan(0.15);
    expect(a.at[1] - groundHeight(a.at[0], a.at[2])).toBeGreaterThan(0.02);
  }
};

describe("a catcher under a pop fly", () => {
  it("throws off his mask before the ball comes down, and keeps a helmet behind it on", () => {
    const track = catcherOf(pop);
    const { taken, thrown } = track.headgear!;
    const caught = track.reaches.find(({ hand }) => hand === "glove")!;
    expect(thrown!.t).toBeLessThan(caught.t - 0.5);
    const { head } = track.equipment;
    expect(isMask(head)).toBe(true);
    expect(headAt(track, taken! - 0.01)).toBe(head);
    expect(looseGear(track, taken! - 0.01)).toBeNull();
    const under = head === "mask" ? "shell" : "none";
    expect(headAt(track, taken!)).toBe(under);
    expect(headAt(track, pop.duration)).toBe(under);
  });

  it("has it in his hand, and then it flies and stays where it lands", () => {
    const track = catcherOf(pop);
    const { taken, thrown } = track.headgear!;
    for (const t of [taken!, thrown!.t - 0.01])
      expect(apart(looseGear(track, t)!.at, handPoint(track, t, "throwing"))).toBeLessThan(0.25);
    expectWhole(pop, taken!, thrown!.t + 1.5);
    // It rolls on a little from where he threw it.
    const { at } = fallenAt(track, Infinity);
    const [x, z] = thrown!.toward!;
    expect(Math.hypot(at[0] - x, at[2] - z)).toBeLessThan(2.5);
  });

  it("picks it up afterwards and has it on again for the next pitch", () => {
    const track = catcherOf(next);
    const { lies, taken, on } = track.headgear!;
    expect(lies!.at).toEqual(fallenAt(catcherOf(pop), Infinity).at);
    expectWhole(next, 0, on! - 0.02);
    const [x, , z] = handPoint(track, taken!, "throwing");
    expect(Math.hypot(x - lies!.at[0], z - lies!.at[2])).toBeLessThan(0.2);
    expect(on!).toBeLessThan(next.thrownAt! - 2);
    expect(headAt(track, on!)).toBe(catcherOf(pop).equipment.head);
    expect(stageAfter(next).players.find(({ role }) => role === "C")?.gear).toBeUndefined();
  });

  it("simply has it on again when the time between two pitches is cut short", () => {
    expect(isMask(headAt(catcherOf(hurried), 0))).toBe(true);
  });
});

describe("where the mask goes", () => {
  /** What he does with it when these others stand about, for good. */
  const throwPast = (others: GroundPoint[], headgear?: ActorTrack["headgear"]) => {
    const { reaches, ...rest } = catcherOf(pop);
    const track = { ...rest, reaches: reaches.filter(({ like }) => !like), headgear };
    const [, { yaw }] = track.path;
    const standing = others.map((at, i) => {
      const path = [{ t: 0, at, yaw }];
      return [`ump_${i}`, { track: { ...track, path, headgear: undefined } }] as const;
    });
    const actors = new Map<string, unknown>([["C", { track, reach: () => {} }], ...standing]);
    throwOffMask({ actors } as unknown as ScriptDraft);
    return track.headgear;
  };

  it("never flies through somebody on its way", () => {
    const { t, toward } = catcherOf(pop).headgear!.thrown!;
    const to = toward!;
    const { at } = sampleRoot(catcherOf(pop), t);
    const halfway: GroundPoint = [(at[0] + to[0]) / 2, (at[1] + to[1]) / 2];
    const around = throwPast([halfway])!.thrown!.toward!;
    expect(Math.hypot(around[0] - to[0], around[1] - to[1])).toBeGreaterThan(0.5);
    // With people on every side he keeps it on.
    const ring = Array.from({ length: 12 }, (_, i): GroundPoint => {
      const angle = (i / 12) * 2 * Math.PI;
      return [at[0] + 1.1 * Math.sin(angle), at[1] + 1.1 * Math.cos(angle)];
    });
    expect(throwPast(ring)).toBeUndefined();
  });

  it("stays on when he has only just put it on again", () => {
    const fetched = { lies: { at: [2, 0, 3], turn: [0, 0, 0, 1] }, taken: 3, on: 6 } as const;
    expect(throwPast([], fetched)).toBe(fetched);
  });
});

describe("a catcher whose pitch got by him", () => {
  it("throws off his mask as he runs after it, and takes it along on his way back", () => {
    const { thrown: away, next: after } = firstThrown(WILD_SEED, false);
    const track = catcherOf(away);
    const { taken, thrown } = track.headgear!;
    expect(track.segments.find(({ t0, t1 }) => t0 <= taken! && t1 > taken!)?.motion).toBe("run");
    const gets = track.reaches.findLast(({ hand, like }) => hand === "glove" && !like)!;
    expect(gets.t - thrown!.t).toBeGreaterThan(0.6);
    expectWhole(away, taken!, thrown!.t + 1.5);
    expect(catcherOf(after).headgear!.lies!.at).toEqual(fallenAt(track, Infinity).at);
    expect(isMask(headAt(catcherOf(after), after.thrownAt!))).toBe(true);
  });
});
