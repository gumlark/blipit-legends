import type { Track } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import type { RecordedStep } from "@feat/gameplay/context/playEvents";

import { spotOn, wayOf } from "./followTrack";
import { type LiveBall, roleOf } from "./inPlay";
import { TICKS } from "./recordedBall";

/** Seconds after the blow in which the ball is back where the engine has it. */
const BACK_ON_WAY = 0.8;

type Flight = Extract<BallSegment, { kind: "flight" }>;

/**
 * On screen a runner can be a stride from where the engine has him, because he comes from where the
 * picture had him before. A throw that strikes him goes to where he is seen, a little more with every
 * meter, and comes back to its own way after it.
 */
export const meetRunners = (
  { draft, event, contactAt }: LiveBall,
  { track, steps }: { track: Track; steps: RecordedStep[] },
): void => {
  for (const step of steps) {
    const move = step.type === "struck" && event.moves.find((m) => m.playerId === step.runner);
    if (!move || step.type !== "struck" || !step.path) continue;
    const { ball } = draft;
    // A slide is drawn from the bag that its foot touches, so it is where the engine has it.
    const { runner, path } = step;
    if (track.slides?.some((s) => s.runner === runner && s.start <= path.startTick)) continue;
    const t = contactAt + (step.path.startTick + (step.path.strikes?.[0]?.tick ?? 0)) / TICKS;
    const [hit, before] = [
      draft.get(roleOf(move)).where(t).at,
      spotOn(wayOf(track, step.runner, contactAt), t),
    ];
    const off = [hit[0] - before[0], hit[1] - before[1]];
    const last = ball.findLastIndex((s) => s.kind !== "flight" && s.t0 < t);
    const next = ball.findIndex((s) => s.kind !== "flight" && s.t0 > t);
    const legs = (next < 0 ? ball.slice(last + 1) : ball.slice(last + 1, next)) as Flight[];
    if (!legs.length) continue;
    const from = legs[0].t0;
    const until = Math.min(legs[legs.length - 1].t1, t + BACK_ON_WAY);
    const shift = ([x, y, z]: Vec3, when: number): Vec3 => {
      const k = Math.max(0, when < t ? (when - from) / (t - from) : (until - when) / (until - t));
      return [x + off[0] * k, y, z + off[1] * k];
    };
    for (const leg of legs)
      Object.assign(leg, { from: shift(leg.from, leg.t0), to: shift(leg.to, leg.t1) });
  }
};
