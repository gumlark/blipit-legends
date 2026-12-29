import { DEFENSIVE_POSITIONS, distance } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { flightSpanAt } from "@blipit/scene3d/timeline/flightSpan";
import type { ActorRole } from "@blipit/scene3d/timeline/types";

import type { ActorDraft } from "./actorDraft";
import type { ScriptDraft } from "./scriptDraft";

/** Seconds in the air that leave two people time to call for it, and to get in each other's way. */
const HANGS = 1.8;
/** Metres from where it comes down that make it anybody's ball, and metres they came for it. */
const WITHIN = 7.5;
const CAME = 5;
/** Seconds until the answer to a shrug, and of a look at each of them. */
const ANSWERS = 1.5;
const LOOK = 2.3;

/** A ball that dropped between two fielders: who pulled up, and who had to pick it up. */
export interface MixUp {
  pulledUp: ActorDraft;
  picked: ActorDraft;
}

/** Whether a ball in the air came down with two fielders there for it and neither of them had it. */
export const mixUpOf = (draft: ScriptDraft, contactAt: number): MixUp | null => {
  const span = flightSpanAt(draft.ball, contactAt);
  if (!span || span.t1 - contactAt < HANGS) return null;
  const { t1: down, to } = span;
  const held = draft.ball.find(({ kind, t0 }) => kind === "held" && t0 > contactAt);
  if (held?.kind !== "held" || held.t0 <= down + 0.05) return null;
  const spot = [to[0], to[2]] as const;
  const there = DEFENSIVE_POSITIONS.map((role) => {
    const actor = draft.get(role);
    const metres = distance(actor.where(down).at, spot);
    return { role, actor, metres, came: distance(actor.where(contactAt).at, spot) - metres };
  })
    .filter(({ metres, came }) => metres < WITHIN && came > CAME)
    .sort((a, b) => a.metres - b.metres);
  const picked = there.find(({ role }) => role === held.by);
  const other = there.find(({ role }) => role !== held.by);
  return picked && other ? { pulledUp: other.actor, picked: picked.actor } : null;
};

/** Seconds that the two of them need for it, with a camera on each. */
export const mixUpSeconds = LOOK * 2 + 0.4;

/** Hands out from the one who pulled up, and a hand on the chest from the other. */
export const sortItOut = (
  draft: ScriptDraft,
  { pulledUp, picked }: MixUp,
  { from, until }: { from: number; until: number },
): void => {
  const turnTo = (actor: ActorDraft, other: ActorDraft, t: number): number =>
    actor.face(Math.max(t, actor.idleFrom), other.where(t).at);
  const asks = turnTo(pulledUp, picked, from);
  const answers = Math.max(turnTo(picked, pulledUp, from + 0.3), asks + ANSWERS);
  const ends = (t: number, motion: "field_shrug" | "field_my_bad") =>
    t + getMotionInfo(motion).duration <= until + 0.6;
  if (!ends(asks, "field_shrug")) return;
  pulledUp.play("field_shrug", asks, "stand");
  const show = (t: number, subject: ActorRole) =>
    draft.shot({ t, kind: "player_close", subject, size: "waist" });
  show(Math.max(from, asks - 0.3), pulledUp.track.role);
  if (!ends(answers, "field_my_bad")) return;
  picked.play("field_my_bad", answers, "stand");
  show(Math.max(answers - 0.2, asks - 0.3 + LOOK * 0.8), picked.track.role);
};
