import { groundHeight } from "@blipit/scene3d/field/ground";
import { solePoint } from "@blipit/scene3d/motion/reach";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "../timeline/buildScript";

/** Seconds for which a run can have both feet in the air. A real sprinter has 0.13. */
const FLIES = 0.18;
/** Metres over the ground from which a sole is in the air. */
const OFF = 0.05;
const STEP = 1 / 120;

/** Movements in which somebody has a glove on the ball. */
const HANDLES = new Set<MotionName>([
  "field_ground",
  "field_backhand",
  "field_catch_chest",
  "field_catch_high",
  "field_catch_run",
  "field_slide",
  "field_dive",
]);

/** Radians that the hips can turn from one picture to the next, a sixtieth of a second later. */
const TURNS = 1.2;

/** The most that the hips turn between two pictures from `from` until `until`. */
const turnsAtOnce = (track: ActorTrack, from: number, until: number): number => {
  const yawAt = (t: number): number => {
    const { pose, root } = sampleActor(track, t);
    return root.yaw + pose.pelvisRot[0];
  };
  let most = 0;
  let yaw = yawAt(from);
  for (let t = from; t < until; t += 1 / 60) {
    const next = yawAt(t + 1 / 60);
    const by = next - yaw;
    yaw = next;
    most = Math.max(most, Math.abs(Math.atan2(Math.sin(by), Math.cos(by))));
  }
  return most;
};

/** The longest time that both feet are in the air from `from` until `until`. */
const inAir = (track: ActorTrack, from: number, until: number): number => {
  let [longest, since] = [0, from];
  for (let t = from; t < until; t += STEP) {
    const { pose, root, scale } = sampleActor(track, t);
    const heights = (["l", "r"] as const).map((side) => {
      const [x, y, z] = toWorld(root, scale, solePoint(pose, side));
      return y - groundHeight(x, z);
    });
    if (Math.min(...heights) < OFF) since = t;
    longest = Math.max(longest, t - since);
  }
  return longest;
};

/** Seen in play: after a drop the first baseman glided to the ball in one leap. */
export const checkShortChases = async (seed: number): Promise<{ first: number; loose: number }> => {
  const engine = await loadGameEngine();
  const game = startEngineGame(seed, {}, engine);
  const events = new Map<number, PlayEvent>();
  game.playOut(() =>
    (game.events() as PlayEvent[]).forEach((event) => events.set(event.seq, event)),
  );
  return inspectShortChases(seed, events.values());
};

/** Apply the same foot and hip limits to live games and recorded plays. */
export const inspectShortChases = (seed: number, events: Iterable<PlayEvent>) => {
  const seen = { first: 0, loose: 0 };
  const movement = currentMovement();
  for (const event of events) {
    if (event.kind !== "pitch") continue;
    const steps = event.recorded?.steps ?? [];
    const takes = steps.filter(({ type }) => type === "fielded" || type === "misplayed");
    if (!takes.length) continue;
    const script = buildPlayScript(event, { stage: null, pacing: "realistic", movement });
    for (const track of script.actors.filter(({ playerId }) =>
      takes.some((step) => "by" in step && step.by === playerId),
    ))
      for (const { motion, t0 } of track.segments)
        if (motion === "field_ground" || motion === "field_backhand")
          expect(
            turnsAtOnce(track, t0 - 0.05, t0 + 0.3),
            `${seed}:${event.seq}, ${track.role}, turn at ${t0.toFixed(2)} s`,
          ).toBeLessThan(TURNS);
    for (const { track, before, after } of script.actors.flatMap((track) =>
      track.segments.slice(1).map((after, i) => ({ track, before: track.segments[i], after })),
    )) {
      const short = before.t1 - before.t0 < 0.8;
      if (!takes.some((step) => "by" in step && step.by === track.playerId)) continue;
      if (!short || !["jog", "run"].includes(before.motion)) continue;
      if (!["field_ground", "field_backhand", "stand"].includes(after.motion)) continue;
      if (!track.segments.some((s) => s.motion === "field_ground" && s.t0 - before.t1 < 0.3))
        continue;
      // He had a glove on it before, and it is loose again.
      if (track.segments.some((s) => s.t0 < before.t0 && HANDLES.has(s.motion))) seen.loose++;
      else seen.first++;
      const name = `${seed}:${event.seq}, ${track.role}, ${before.t0.toFixed(2)} s`;
      expect(inAir(track, before.t0, after.t1), name).toBeLessThan(FLIES);
    }
  }
  return seen;
};
