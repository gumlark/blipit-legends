import type { DefensivePosition, GroundPoint } from "@blipit/scene3d/field/geometry";
import { DEFENSIVE_POSITIONS, distance } from "@blipit/scene3d/field/geometry";
import { slideSeconds } from "@blipit/scene3d/motion";

import type { ActorDraft } from "./actorDraft";
import type { Bag } from "./fielding";
import { bagSpot, offBag } from "./fielding";
import { type LiveBall, roleOf } from "./inPlay";

/** Seconds to ease the last few strides of an unopposed cover off the runner's line. */
const APPROACH = 1.5;

/** Metres from the middle of a bag at which a runner is on it. */
const ON_IT = 0.6;
/** Metres from a bag at which somebody who was tagged out there may have come to a stop. */
const TAGGED_WITHIN = 1.2;
const BAGS: readonly Bag[] = [0, 1, 2];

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

/** Where somebody who was tagged out at a bag is on their feet again. A slide only gets there at its end. */
const getsUpAt = (runner: ActorDraft, tagged: number): GroundPoint | undefined =>
  Array.from({ length: 12 }, (_, i) => runner.where(tagged + i * 0.2).at).find((at) =>
    BAGS.some((bag) => distance(at, bagSpot(bag)) <= TAGGED_WITHIN),
  );

/** The bag at which a runner ends up on their feet, and exactly where. `anyBag`: not only his own. */
const standsAt = (
  { to }: { to: number | "home" | "out" },
  runner: ActorDraft,
  done: number,
  anyBag: boolean,
): { bag: Bag; spot: GroundPoint } | null => {
  const out = to === "out";
  const spot = out ? getsUpAt(runner, done) : runner.track.path.at(-1)!.at;
  if (!spot) return null;
  const near = out ? TAGGED_WITHIN : ON_IT;
  const bag = BAGS.find((one) => distance(spot, bagSpot(one)) <= near);
  return bag === undefined || (!out && !anyBag && to !== bag) ? null : { bag, spot };
};

/** Ordinary crossing avoidance preserves endpoints, including two people on one bag. */
export const roomAtBag = (
  { event, draft }: LiveBall,
  free: ReadonlyMap<DefensivePosition, number>,
): void => {
  if (event.endsGame || event.result === "homerun") return;
  for (const move of event.moves) {
    // Everybody goes in after the last out. Until then a runner who isn't the one stands on the bag
    // he ran to, whichever it is.
    if (move.to === "home" || (move.to === "out" && event.endsHalf)) continue;
    const runner = draft.get(roleOf(move));
    for (const role of DEFENSIVE_POSITIONS) {
      const actor = draft.get(role);
      const done = Math.max(free.get(role)!, actor.idleFrom);
      // Whoever is out there gets up inside the fielder just the same, and goes off after that.
      const stands = standsAt(move, runner, done, event.endsHalf);
      if (!stands || distance(actor.track.path.at(-1)!.at, stands.spot) >= 0.95) continue;
      giveWay(actor, free.get(role)!, offBag(stands.bag), stands.spot);
    }
  }
};
