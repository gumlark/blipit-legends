import type { Vec3 } from "../field/geometry";
import { type FootPush, footPushes } from "./footPushes";
import { sampleRoot } from "./sampling";
import type { ActorTrack } from "./types";

/**
 * The soft part of a body doesn't stop with the bones. It hangs on them like a weight on a damped
 * spring, about five swings a second that die out within two or three of them. Both are estimates
 * for a belly under a jersey.
 */
const SWINGS = 2 * Math.PI * 5;
const DAMPED = 0.28;
const DECAY = DAMPED * SWINGS;
const TURNS = SWINGS * Math.sqrt(1 - DAMPED * DAMPED);
/** After this many seconds nothing is left of a push. */
const FORGOTTEN = 0.6;
const GRAVITY = 9.81;
/** Nothing soft goes farther than this, metres. */
const MOST = 0.025;

/** How far it has moved `since` seconds after a steady push of 1 m/s² set in. */
const answer = (since: number): number =>
  since <= 0
    ? 0
    : (1 -
        Math.exp(-DECAY * since) *
          (Math.cos(TURNS * since) + (DECAY / TURNS) * Math.sin(TURNS * since))) /
      SWINGS ** 2;

const goesOn = (push: FootPush, next?: FootPush): boolean =>
  !!next && next.lands - push.lifts < 0.25;

const STILL: Vec3 = [0, 0, 0];
/**
 * How far the softest part of somebody has moved against his bones at a moment: to his left, up and
 * forward, in metres. It only follows his steps, for the picture, and never changes a play.
 */
export const softGive = (track: ActorTrack, t: number): Vec3 => {
  const pushes = footPushes(track);
  let last = pushes.length - 1;
  while (last >= 0 && pushes[last].lands > t) last -= 1;
  if (last < 0 || t - pushes[last].lifts > FORGOTTEN) return STILL;
  let [x, y, z] = [0, 0, 0];
  for (let i = last; i >= 0 && t - pushes[i].lifts < FORGOTTEN; i -= 1) {
    const { lands, lifts, force, load, kg } = pushes[i];
    const stance = answer(t - lands) - answer(t - lifts);
    // Standing still he already carries his weight, so only what is over it counts.
    y -= (load / kg - GRAVITY) * stance;
    x += (force[0] / kg) * stance;
    z += (force[1] / kg) * stance;
    // Between two steps he falls, and it floats up.
    if (goesOn(pushes[i], pushes[i + 1]))
      y += GRAVITY * (answer(t - lifts) - answer(t - pushes[i + 1].lands));
  }
  const { yaw } = sampleRoot(track, t);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const far = Math.hypot(x, y, z);
  // It is held harder the farther it goes.
  const share = far > 0 ? (MOST * Math.tanh(far / MOST)) / far : 1;
  return [(x * c - z * s) * share, y * share, (x * s + z * c) * share];
};
