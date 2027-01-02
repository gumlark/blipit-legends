import { BAG_HALF, BAG_HEIGHT, bagInset, THIRD } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { BodyCheck, loadParts } from "@blipit/scene3d/renderer/characters/bodyCheck.testHelper";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { beforeAll, describe, expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { wayOf } from "./followTrack";
import type { PlayScript } from "./playScript";

/** Metres a second that nobody runs, not even to get to where the game had him. */
const TOO_FAST = 12;

/** The third baseman gets in the way of a runner who comes round third, and both go down. */
describe("a runner and a fielder who run into each other", () => {
  let script: PlayScript;
  let fallen: ActorTrack[];
  beforeAll(async () => {
    const [event] = await recordedGame(233, 83);
    script = buildPlayScript(event, { stage: null, pacing: "realistic" });
    fallen = script.actors.filter(({ knockedDown }) => knockedDown);
  });

  it("both go down at the same moment, right next to each other", () => {
    expect(fallen.map(({ role }) => role).sort()).toEqual(["3B", "runner_2"]);
    const [a, b] = fallen.map(({ knockedDown }) => knockedDown![0]);
    expect(a.t).toBe(b.t);
    const [p, q] = fallen.map((track) => sampleRoot(track, a.t).at);
    const apart = Math.hypot(p[0] - q[0], p[1] - q[1]);
    expect(apart).toBeGreaterThan(0.2);
    expect(apart).toBeLessThan(0.7);
  });

  it("are pushed away from each other", () => {
    const [a, b] = fallen.map(({ knockedDown }) => knockedDown![0].push);
    expect(a[0] * b[0] + a[1] * b[1]).toBeLessThan(0);
  });

  it("lie where the game had them, and are up when the game says", () => {
    const { event } = script;
    const recorded = "recorded" in event ? event.recorded : undefined;
    const steps = recorded!.steps.filter((step) => step.type === "fell");
    for (const track of fallen) {
      const [{ t, until }] = track.knockedDown!;
      const fell = steps.find(({ who }) => who === track.playerId)!;
      const contactAt = t - fell.tick / 50;
      const way = wayOf(recorded!.track!, track.playerId, contactAt);
      const lies = way.filter((stop) => stop.t > t && stop.t < until);
      expect(lies.length).toBeGreaterThan(0);
      for (const { t: when, at } of lies) {
        const drawn = sampleRoot(track, when).at;
        expect(Math.hypot(drawn[0] - at[0], drawn[1] - at[1])).toBeLessThan(0.15);
      }
      expect(sampleActor(track, t + 0.8).pose.pelvis[1]).toBeLessThan(0.4);
      expect(sampleActor(track, until + 0.4).pose.pelvis[1]).toBeGreaterThan(0.75);
    }
  });

  it("follows the recorded turn after getting up before scoring", () => {
    const { event } = script;
    const recorded = "recorded" in event ? event.recorded : undefined;
    const runner = fallen.find((track) => track.role === "runner_2")!;
    const [{ t, until }] = runner.knockedDown!;
    const fall = recorded!.steps.find((s) => s.type === "fell" && s.who === runner.playerId);
    if (fall?.type !== "fell") throw Error("Missing runner fall");
    const zero = t - fall.tick / 50;
    const touches = recorded!.steps.flatMap((s) =>
      s.type === "touched" && s.runner === runner.playerId ? [[s.bag, s.tick]] : [],
    );
    expect(touches).toEqual([
      [3, 300],
      [4, 478],
    ]);
    const way = wayOf(recorded!.track!, runner.playerId, zero);
    expect(sampleRoot(runner, until).speed).toBeLessThan(1);
    expect(sampleRoot(runner, until).yaw).toBeCloseTo(sampleRoot(runner, t).yaw);
    for (const stop of way) {
      if (stop.t < until || stop.t > zero + 478 / 50) continue;
      const [x, z] = sampleRoot(runner, stop.t).at;
      expect(Math.hypot(x - stop.at[0], z - stop.at[1]), `at ${stop.t - zero}s`).toBeLessThan(0.15);
    }
    const feetAt = (tick: number) => {
      const { root, pose, scale } = sampleActor(runner, zero + tick / 50);
      return (["l", "r"] as const).map((side) => toWorld(root, scale, solePoint(pose, side)));
    };
    const onThird = feetAt(300).some(([x, y, z]) => {
      const dx = x - THIRD[0] - bagInset(3);
      return (
        Math.abs(dx) + Math.abs(z - THIRD[1]) <= BAG_HALF * Math.SQRT2 &&
        Math.abs(y - BAG_HEIGHT) < 0.01
      );
    });
    expect(onThird).toBe(true);
    expect(feetAt(478).some(([x, y, z]) => Math.hypot(x, z) < 0.2 && Math.abs(y) < 0.01)).toBe(
      true,
    );
    const [x, z] = sampleRoot(runner, zero + 478 / 50).at;
    expect(Math.hypot(x, z)).toBeLessThan(0.15);
  });

  it("keeps both cleats clear until the recorded third-base step", async () => {
    const tr = fallen.find((a) => a.role === "runner_2")!;
    const zero = contactOf(script);
    const body = new BodyCheck(await loadParts("near"));
    const knees = ["calf_l", "calf_r", "ball_l", "ball_r"] as const;
    const prev = new Map<string, readonly number[]>();
    const relative = new Map<string, readonly number[]>();
    // Include every 60 Hz frame and the half frames around the 50 Hz recording.
    for (let frame = 509; frame <= 759; frame++) {
      const tick = (frame * 50) / 120;
      const { pose, scale, root } = sampleActor(tr, zero + tick / 50);
      body.ground(pose, tr.physique);
      let lowest = Infinity;
      let ground = Infinity;
      for (const mirrored of [false, true]) {
        const shape = body.shape("shoe", tr.physique, mirrored);
        const vertices = body.skin(shape).map((p) => {
          const [x, y, z] = toWorld(root, scale, [p.x, p.y, p.z]);
          const u = x - THIRD[0] - bagInset(3),
            v = z - THIRD[1];
          return [(u + v) / Math.SQRT2, (v - u) / Math.SQRT2, y];
        });
        // Clip each rendered triangle to the four sides of the rotated bag.
        // A sole can cross an edge without any vertex inside.
        for (const p of vertices) ground = Math.min(ground, p[2]);
        const idx = shape.part.index;
        for (let j = 0; j < idx.length; j += 3) {
          let face = [vertices[idx[j]], vertices[idx[j + 1]], vertices[idx[j + 2]]];
          for (const axis of [0, 1])
            for (const sign of [-1, 1]) {
              const next: number[][] = [];
              for (let n = 0; n < face.length; n++) {
                const a = face[n],
                  b = face[(n + 1) % face.length],
                  da = sign * a[axis] - BAG_HALF,
                  db = sign * b[axis] - BAG_HALF;
                if (da <= 0) next.push(a);
                if (da <= 0 !== db <= 0)
                  next.push(a.map((v, k) => v + ((b[k] - v) * da) / (da - db)));
              }
              face = next;
            }
          for (const p of face) lowest = Math.min(lowest, p[2]);
        }
      }
      const joints = jointsOf(pose);

      if (frame >= 670) expect(pose.pelvis[1] * scale).toBeGreaterThan(0.8);
      for (const key of knees) {
        const p = toWorld(root, scale, joints[key]);
        const was = prev.get(key) ?? p;
        const delta = p.map((v, k) => v - was[k]);
        prev.set(key, p);
        // The stationary cleat must not skate across the dirt or the bag.
        if (
          (key === "ball_l" && frame >= 647 && frame <= 707) ||
          (key === "ball_r" && frame > 720 && frame <= 728)
        )
          expect(Math.hypot(...delta), key + " at frame " + frame).toBeLessThan(0.001);
        if (key.startsWith("calf") && frame >= 690) {
          const [x, z] = root.at;
          const local = [p[0] - x, p[1], p[2] - z];
          const last = relative.get(key) ?? local;
          // The same runner's next full stride travels up to 75 mm per 120 Hz frame relative to his root.
          expect(
            Math.hypot(...local.map((v, k) => v - last[k])),
            key + " at frame " + frame,
          ).toBeLessThan(0.08);
          relative.set(key, local);
        }
      }
      expect(ground, "frame " + frame).toBeGreaterThan(-0.002);
      if (frame >= 646 && frame <= 707) expect(ground).toBeLessThan(0.003);
      if (frame < 720 || frame > 728) expect(lowest, "frame " + frame).toBeGreaterThan(BAG_HEIGHT);
      else expect(Math.abs(lowest - BAG_HEIGHT)).toBeLessThan(0.002);
    }
  });

  it("don't get there faster than anybody runs", () => {
    for (const track of fallen)
      for (let t = 0; t < script.revealAt; t += 0.1) {
        const [a, b] = [sampleRoot(track, t).at, sampleRoot(track, t + 0.1).at];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.1).toBeLessThan(TOO_FAST);
      }
  });
});
