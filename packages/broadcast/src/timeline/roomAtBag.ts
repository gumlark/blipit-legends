import type { DefensivePosition, GroundPoint } from "@blipit/scene3d/field/geometry";
import { BASES, DEFENSIVE_POSITIONS, distance } from "@blipit/scene3d/field/geometry";
import { slideSeconds } from "@blipit/scene3d/motion";

import type { ActorDraft } from "./actorDraft";
import { offBag } from "./fielding";
import { type LiveBall, roleOf } from "./inPlay";

/** Seconds to ease the last few strides of an unopposed cover off the runner's line. */
const APPROACH = 1.5;

/** Keep the recorded times and leave the runner's foot on the bag. */
const giveWay = (
  actor: ActorDraft,
  free: number,
  cover: GroundPoint,
  runner: GroundPoint,
): void => {
  const { track, arrival } = actor;
  const { at, yaw } = actor.where(arrival);
  const clear = Math.max(free, ...track.reaches.map(({ t, ease }) => t + ease));
  const last = track.segments.at(-2);
  if (
    last &&
    (last.motion === "run" || last.motion === "jog" || last.motion === "walk") &&
    last.t1 === arrival &&
    arrival - APPROACH >= Math.max(clear, last.t0)
  ) {
    // A covering fielder may get there after the runner. Brake beside the bag
    // instead of going through the runner and only then stepping back.
    track.path = track.path.map((key) => {
      const s = 1 - (arrival - key.t) / APPROACH;
      if (s <= 0) return key;
      const k = s * s * (3 - 2 * s);
      return {
        ...key,
        at: [key.at[0] + k * (cover[0] - at[0]), key.at[1] + k * (cover[1] - at[1])],
      };
    });
    return;
  }
  // The receiver must finish the stretch, tag or relay in the original spot.
  // Stay on this side of the runner as they come up from the slide.
  const gap = distance(at, runner);
  const away = (i: 0 | 1) => runner[i] + ((at[i] - runner[i]) / gap) * 1.35;
  const to: GroundPoint = gap < 0.1 ? cover : [away(0), away(1)];
  const t0 = Math.max(clear, arrival, actor.idleFrom);
  actor.shuffle({ t0, t1: t0 + slideSeconds(distance(at, to)), to, yaw });
};

/** Ordinary crossing avoidance preserves endpoints, including two people on one bag. */
export const roomAtBag = (
  { event, draft }: LiveBall,
  free: ReadonlyMap<DefensivePosition, number>,
): void => {
  if (event.endsHalf || event.endsGame || event.result === "homerun") return;
  for (const move of event.moves) {
    if (typeof move.to !== "number") continue;
    const runner = draft.get(roleOf(move)).track.path.at(-1)!.at;
    if (distance(runner, BASES[move.to]) > 0.6) continue;
    for (const role of DEFENSIVE_POSITIONS) {
      const actor = draft.get(role);
      const at = actor.track.path.at(-1)!.at;
      if (distance(at, runner) < 0.95) giveWay(actor, free.get(role)!, offBag(move.to), runner);
    }
  }
};
