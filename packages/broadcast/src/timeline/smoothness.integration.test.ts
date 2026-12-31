import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { solePoint } from "@blipit/scene3d/motion/reach";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import type { Stage } from "./stage";
import { stageAfter } from "./stage";

/** Stretches of plays that follow each other: the start of one game, and three parts of another. */
const SAVED = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../../../src/test/plays/smoothness.json"), "utf8"),
) as Record<"opening" | "fast" | "brisk" | "realistic", PlayEvent[]>;

const FRAME = 1 / 60;
const DEG = Math.PI / 180;
const RUNS = new Set<MotionName>(["jog", "run", "field_catch_run"]);
/** These bring the body into a run themselves, in the middle of a stride. */
const UNDER_WAY = new Set<MotionName>([
  ...RUNS,
  "bat_drop_run",
  "bat_bunt_run",
  "runner_break",
  "runner_tag_break",
]);
const SIDES = ["l", "r"] as const;

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const size = (a: Vec3): number => Math.hypot(...a);

/** What a viewer sees of someone, in the world: hips, which way they face, hands and soles. */
const outline = (track: ActorTrack, t: number): Vec3[] => {
  const { pose, root, scale } = sampleActor(track, t);
  const facing = root.yaw + pose.pelvisRot[0];
  // Thirty centimetres from the middle, two centimetres are four degrees.
  const hips: Vec3 = [pose.pelvis[0], pose.pelvis[1], pose.pelvis[2]];
  const middle = toWorld(root, scale, hips);
  return [
    middle,
    [middle[0] + 0.3 * Math.sin(facing), middle[1], middle[2] + 0.3 * Math.cos(facing)],
    ...[pose.handL, pose.handR, solePoint(pose, "l"), solePoint(pose, "r")].map((p) =>
      toWorld(root, scale, p),
    ),
  ];
};
const apart = (a: Vec3[], b: Vec3[]): number => Math.max(...a.map((p, i) => size(minus(p, b[i]))));

/** Seconds on each side of a change of movement in which a jump is looked for. */
const AROUND = 0.1;
/** A jump is at the join itself, so a few frames show it. */
const AT_THE_JOIN = 0.05;

/** The stretches of time around the joins between someone's movements. */
const joins = (track: ActorTrack, until: number, around = AROUND): [number, number][] => {
  const end = Math.min(until, track.visible[1]);
  return track.segments.reduce<[number, number][]>((all, { t0 }) => {
    const from = Math.max(track.visible[0], t0 - around);
    const to = Math.min(end, t0 + around);
    if (from >= to) return all;
    const last = all.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else all.push([from, to]);
    return all;
  }, []);
};

/** Moments at which part of a body is in two places at once, more than three centimetres apart. */
const jumpsOf = (track: ActorTrack, until: number): string[] => {
  const jumps: string[] = [];
  for (const [from, to] of joins(track, until, AT_THE_JOIN)) {
    let [t0, was] = [from, outline(track, from)];
    for (let t1 = t0 + FRAME; t1 < to; t1 += FRAME) {
      const now = outline(track, t1);
      let [lo, a, hi, b] = [t0, was, t1, now];
      // Halve the frame, always keeping the half with more movement in it.
      while (hi - lo > 1e-4 && apart(a, b) > 0.03) {
        const mid = (lo + hi) / 2;
        const m = outline(track, mid);
        if (apart(a, m) > apart(m, b)) [hi, b] = [mid, m];
        else [lo, a] = [mid, m];
      }
      if (hi - lo <= 1e-4 && apart(a, b) > 0.03) {
        const { motion } = track.segments.filter((s) => s.t0 <= hi).pop()!;
        const parts = a.map((p, i) => (size(minus(p, b[i])) * 100).toFixed(0)).join(" ");
        jumps.push(`${track.role} ${motion} at ${hi.toFixed(3)}, cm: ${parts}`);
      }
      [t0, was] = [t1, now];
    }
  }
  return jumps;
};

/** A stretch of plays one after the other, as they were filmed. */
const filmed = (name: keyof typeof SAVED, pacing: Exclude<Pacing, "instant">): PlayScript[] => {
  let stage: Stage | null = null;
  return SAVED[name].map((event) => {
    const script = buildPlayScript(event, { stage, pacing });
    stage = stageAfter(script);
    return script;
  });
};

it.each(["fast", "brisk", "realistic"] as const)(
  "nobody is in two places at once, at %s pace",
  (pacing) => {
    const jumps: string[] = [];
    for (const script of filmed(pacing, pacing)) {
      for (const track of script.actors)
        if (!/ump|bench/.test(track.role))
          jumps.push(
            ...jumpsOf(track, script.duration).map((jump) => `#${script.event.seq} ${jump}`),
          );
    }
    // One step of a few centimetres in a whole stretch of plays goes unseen.
    expect(jumps.length, jumps.join("\n")).toBeLessThan(2);
  },
);

interface Trouble {
  frames: number;
  jolts: number;
  heels: string[];
  starts: number;
  slips: string[];
}

/** Everyone in a few plays, frame by frame around their changes of movement. */
const watch = (track: ActorTrack, until: number, seen: Trouble): void => {
  for (const [from, to] of joins(track, until)) {
    let before: { hips: Vec3; pitch: readonly number[] } | null = null;
    let speed: Vec3 | null = null;
    for (let t = from; t < to; t += FRAME) {
      const { pose, root, scale } = sampleActor(track, t);
      const now = {
        hips: toWorld(root, scale, pose.pelvis),
        pitch: [pose.footRotL[1], pose.footRotR[1]],
      };
      seen.frames += 1;
      if (before) {
        const step = minus(now.hips, before.hips);
        const next: Vec3 = [step[0] / FRAME, step[1] / FRAME, step[2] / FRAME];
        if (speed && size(minus(next, speed)) > 0.8) seen.jolts += 1;
        speed = next;
        const { pitch } = before;
        const heel = Math.max(...now.pitch.map((p, i) => Math.abs(p - pitch[i]))) / DEG;
        if (heel > 45) seen.heels.push(`${track.role} ${heel.toFixed(0)}° at ${t.toFixed(2)}`);
      }
      before = now;
    }
  }
  track.segments.slice(1).forEach(({ motion, t0 }, i) => {
    const still = Math.max(...[-0.1, -1e-3].map((d) => sampleRoot(track, t0 + d).speed)) < 0.1;
    const outside = t0 < track.visible[0] + 0.1 || t0 > Math.min(until, track.visible[1]) - 0.1;
    if (!RUNS.has(motion) || UNDER_WAY.has(track.segments[i].motion) || !still || outside) return;
    seen.starts += 1;
    const [stood, gone] = [t0 - 1e-3, t0 + 0.05].map((at) => {
      const { pose, root, scale } = sampleActor(track, at);
      return SIDES.map((side) => toWorld(root, scale, solePoint(pose, side)));
    });
    // At least the foot that pushes off is still where it was.
    const moved = Math.min(...SIDES.map((_, n) => size(minus(gone[n], stood[n]))));
    if (moved > 0.05) seen.slips.push(`${track.role} ${moved.toFixed(2)} m at ${t0.toFixed(2)}`);
  });
};

it("nobody jerks, snaps a heel or starts a run with both feet off their place", () => {
  const seen: Trouble = { frames: 0, jolts: 0, heels: [], starts: 0, slips: [] };
  // Two hits, a walk's worth of pitches and a change of sides.
  for (const script of filmed("opening", "realistic"))
    for (const track of script.actors)
      if (!/ump|coach|bench/.test(track.role)) watch(track, script.duration, seen);
  expect(seen.starts).toBeGreaterThan(20);
  expect(seen.slips).toEqual([]);
  expect(seen.heels).toEqual([]);
  // Two in a hundred when runs still began in the middle of a stride.
  expect(seen.jolts / seen.frames).toBeLessThan(0.005);
});
