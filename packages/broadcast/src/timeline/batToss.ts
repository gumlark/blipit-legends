import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { bottomHand } from "@blipit/scene3d/timeline/sampling";

import type { ActorDraft } from "./actorDraft";
import type { ScriptDraft } from "./scriptDraft";

/** Metres the hand swings out to its own side, up and ahead as it lets go of the bat. */
const FLICK = { aside: 0.42, up: 0.16, ahead: 0.08 };
/** Seconds the arm takes for it, and for coming back. */
const SWINGS = 0.26;
/** Seconds until the bat is on the ground. */
const LANDS = 0.45;

/**
 * Somebody on his way tosses his bat to the side, away from his legs. Called once his way is
 * planned, because the hand is wherever he has got to by then.
 */
export const tossAside = (draft: ScriptDraft, actor: ActorDraft, t: number): void => {
  const { track } = actor;
  track.equipment.batUntil = t;
  const side = bottomHand(track);
  const hand = (side === "l") === (track.throws === "R") ? "glove" : "throwing";
  const { yaw } = actor.where(t);
  const [x, y, z] = actor.hand(hand, t - 1e-3);
  const aside = FLICK.aside * (side === "l" ? 1 : -1);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const out: Vec3 = [
    x + aside * c + FLICK.ahead * s,
    y + FLICK.up,
    z - aside * s + FLICK.ahead * c,
  ];
  // Still on its way out as the fingers open.
  actor.reach(hand, t + 0.1, out, SWINGS);
  draft.sound(t + LANDS, "bat_drop", out, 0.3);
};
