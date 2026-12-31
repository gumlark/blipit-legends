import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { headAt, headPoint, isMask, looseGear } from "@blipit/scene3d/timeline/headgear";
import { handPoint } from "@blipit/scene3d/timeline/sampling";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { type Stage, stageAfter } from "./stage";

const umpireOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "ump_plate")!;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

interface Pair {
  off: PlayScript;
  next: PlayScript;
  hurried: PlayScript;
}
/** Every play of three innings in which he takes it off, with the one after it. */
const pairs: Pair[] = [];
let scripts: PlayScript[] = [];
beforeAll(() => {
  const game = startEngineGame(13);
  let stage: Stage | null = null;
  let last = 0;
  while (pairs.length < 12 && !game.view().gameOver) {
    game.pitch();
    for (const event of game.events().filter(({ seq }) => seq > last)) {
      last = event.seq;
      const script = buildPlayScript(event, { stage, pacing: "realistic" });
      const before = scripts.at(-1);
      if (before && (umpireOf(before).headgear?.taken ?? 0) > 0)
        pairs.push({
          off: before,
          next: script,
          hurried: buildPlayScript(event, { stage, pacing: "fast" }),
        });
      scripts = [...scripts, script];
      stage = stageAfter(script);
    }
  }
}, 100_000);

describe("the plate umpire's mask", () => {
  it("comes off when the ball is in play, and only then", () => {
    const hits = scripts.filter(({ hit }) => hit);
    const off = hits.filter((script) => umpireOf(script).headgear?.hand === "glove");
    expect(off.length / hits.length).toBeGreaterThan(0.9);
    for (const script of scripts.filter(
      ({ event }) => event.kind === "pitch" && event.outcome === "ball",
    ))
      expect(umpireOf(script).headgear?.taken ?? -1).toBeLessThan(0);
  });

  it.each(["off", "next"] as const)(
    "is in his left hand from then on, never jumps, and never touches the ground, %s",
    (play) => {
      for (const pair of pairs) {
        const script = pair[play];
        const track = umpireOf(script);
        const { taken = 0, on = script.duration } = track.headgear!;
        let before: Vec3 | null = null;
        for (let t = Math.max(0, taken); t < on - 0.01; t += 0.02) {
          const { at } = looseGear(track, t)!;
          if (before) expect(apart(before, at), `at ${t.toFixed(2)}`).toBeLessThan(0.2);
          before = at;
          expect(at[1] - groundHeight(at[0], at[2])).toBeGreaterThan(0.05);
          expect(apart(at, handPoint(track, t, "glove"))).toBeLessThan(0.3);
        }
      }
    },
    60_000,
  );

  it("hangs down as long as he only stands there", () => {
    const { off } = pairs[0];
    const track = umpireOf(off);
    for (let t = track.headgear!.taken! + 1.2; t < off.duration; t += 0.1)
      expect(handPoint(track, t, "glove")[1], `at ${t.toFixed(1)}`).toBeLessThan(1.1);
  });

  it("leaves the arm on the body in every movement", () => {
    for (const { off } of pairs.slice(0, 4)) {
      const track = umpireOf(off);
      for (let t = 0; t < off.duration; t += 0.1)
        expect(
          apart(handPoint(track, t, "glove"), headPoint(track, t)),
          `at ${t.toFixed(1)}`,
        ).toBeLessThan(1.35);
    }
  });

  it("does not come off in the middle of a signal", () => {
    for (const { off } of pairs) {
      const track = umpireOf(off);
      const { taken } = track.headgear!;
      const doing = track.segments.find(({ t0, t1 }) => t0 <= taken! && taken! < t1)!;
      expect(doing.motion).not.toMatch(/^umpire_(?!ready)/);
    }
  });

  it("hangs where it hung when the picture goes on with the next play", () => {
    for (const { off, next } of pairs) {
      const [a, b] = [looseGear(umpireOf(off), off.duration), looseGear(umpireOf(next), 0)];
      expect(b).not.toBeNull();
      expect(Math.abs(a!.at[1] - b!.at[1])).toBeLessThan(0.35);
    }
  });

  it("is on again before the next pitch, or at once when there is no time to show it", () => {
    for (const { next, hurried } of pairs) {
      const track = umpireOf(next);
      if (next.thrownAt !== undefined) {
        expect(track.headgear!.on).toBeLessThan(next.thrownAt - 1);
        expect(isMask(headAt(track, next.thrownAt))).toBe(true);
      }
      expect(isMask(headAt(umpireOf(hurried), 0))).toBe(true);
    }
  });

  it("is of one style all game", () => {
    expect(new Set(scripts.map((script) => umpireOf(script).equipment.head)).size).toBe(1);
  });
});
