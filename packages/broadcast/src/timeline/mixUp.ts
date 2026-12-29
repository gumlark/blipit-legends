import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import {
  DEFENSIVE_POSITIONS,
  distance,
  fenceDistance,
  HOME,
  yawToward,
} from "@blipit/scene3d/field/geometry";
import { flightSpanAt } from "@blipit/scene3d/timeline/flightSpan";
import { turnBy } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

import type { ActorDraft } from "./actorDraft";
import type { ScriptDraft } from "./scriptDraft";

/** Seconds in the air that leave two people time to call for it, and to get in each other's way. */
const HANGS = 1.8;
/** Metres from where it comes down that make it anybody's ball, and metres they came for it. */
const WITHIN = 7.5;
const CAME = 5;
/** Highest that a ball is when it lands on the grass, not in a glove; metres. */
const ON_THE_GRASS = 0.3;
/** Whoever left their feet for it did not leave it to anybody. */
const LEFT_THEIR_FEET = /^field_(dive|layout|leap)/;
/** Seconds until the answer to a shrug, and with the camera on the first of them. */
const ANSWERS = 1.5;
const FIRST_LOOK = 1.8;
/** Seconds of somebody turning to the other that the camera shows before that. */
const COMES_ROUND = 1.2;
/** Metres between them that keep two pairs of arms apart, and how fast one makes that room. */
const ROOM = 2.4;
const STROLL = 1.15;
/** Furthest that anybody goes to the side for it, and what an arm needs in front of the wall; metres. */
const MOST_STEPS = 4;
const WALL_ROOM = 1.2;
/** Share of the way between them that has to go across the picture: less, and one is behind the other. */
const SIDEWAYS = 0.45;
/** Fewer metres than this are not worth a walk. */
const HARDLY = 0.3;
/** Furthest that either turns away from home plate, where the camera is; the eyes do the rest. */
const TURNED = (65 * Math.PI) / 180;

/** A ball that dropped between two fielders: who left it, and who had to pick it up. */
export interface MixUp {
  left: ActorDraft;
  picked: ActorDraft;
}

/** Whether a ball in the air came down with two fielders there for it and neither touched it. */
export const mixUpOf = (draft: ScriptDraft, event: PlayEvent, contactAt: number): MixUp | null => {
  if (event.kind !== "pitch" || event.outcome !== "in_play") return null;
  if (event.result === "reached_on_error") return null;
  const span = flightSpanAt(draft.ball, contactAt);
  if (!span || span.t1 - contactAt < HANGS || span.to[1] > ON_THE_GRASS) return null;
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
  if (!picked || !other) return null;
  const tried = ({ actor: { track } }: typeof picked): boolean =>
    track.segments.some(({ motion, t1 }) => LEFT_THEIR_FEET.test(motion) && t1 > contactAt);
  return tried(picked) || tried(other) ? null : { left: other.actor, picked: picked.actor };
};

/** Toward each other, but never with their back to the camera behind home plate. */
const openTo = (here: GroundPoint, other: GroundPoint): number => {
  const home = yawToward(here, HOME);
  const away = turnBy(0, yawToward(here, other) - home, 1);
  return home + Math.max(-TURNED, Math.min(TURNED, away));
};

/** Straight in from the wall, as far as somebody's arms need. */
const offTheWall = (at: GroundPoint): GroundPoint => {
  const most = fenceDistance(Math.atan2(at[0], -at[1])) - WALL_ROOM;
  const share = Math.min(1, most / distance(at, HOME));
  return [at[0] * share, at[1] * share];
};

/** Metres between two people as the camera behind home plate sees them. */
const beside = (a: GroundPoint, b: GroundPoint): number =>
  Math.abs(a[0] * b[1] - a[1] * b[0]) / (distance(b, HOME) || 1);

/** Whether their hands are clear of each other, and neither talks to the other over a shoulder. */
const canTalk = (a: GroundPoint, b: GroundPoint): boolean =>
  distance(a, b) >= ROOM && beside(a, b) >= distance(a, b) * SIDEWAYS;

/** Where to stand to talk to the other: a few steps to the side, as home plate sees it. */
const roomFrom = (here: GroundPoint, other: GroundPoint): GroundPoint => {
  const long = distance(here, HOME) || 1;
  const across: GroundPoint = [-here[1] / long, here[0] / long];
  const side = (here[0] - other[0]) * across[0] + (here[1] - other[1]) * across[1];
  const way = side < 0 ? -1 : 1;
  const spot = (metres: number): GroundPoint =>
    offTheWall([here[0] + across[0] * way * metres, here[1] + across[1] * way * metres]);
  let metres = 0;
  while (metres < MOST_STEPS && !canTalk(spot(metres), other)) metres += 0.1;
  return spot(metres);
};

/**
 * Hands out from the one who left it, and a hand on the chest from the other. Returns when both are
 * done.
 */
export const sortItOut = (draft: ScriptDraft, { left, picked }: MixUp, from: number): number => {
  const free = (actor: ActorDraft): number => Math.max(from, actor.idleFrom, actor.arrival);
  const turnTo = (actor: ActorDraft, other: ActorDraft): number => {
    const t = free(actor);
    return actor.face(t, openTo(actor.where(t).at, other.where(t).at));
  };
  const gesture = (actor: ActorDraft, other: ActorDraft, at: number, mine: boolean): number => {
    const end = actor.play(mine ? "field_my_bad" : "field_shrug", at, "stand");
    const { segments } = actor.track;
    for (const segment of segments) if (segment.t0 === at) segment.watch = other.where(at).at;
    return end;
  };

  const stroll = (actor: ActorDraft, to: GroundPoint, other: GroundPoint): void => {
    const t0 = free(actor);
    const metres = distance(actor.where(t0).at, to);
    if (metres < HARDLY) return;
    actor.go({ t0, t1: t0 + metres / STROLL, via: [to], yaw: openTo(to, other) });
  };
  const restOf = (actor: ActorDraft): GroundPoint => actor.where(free(actor)).at;

  stroll(picked, offTheWall(restOf(picked)), restOf(left));
  const there = restOf(picked);
  stroll(left, roomFrom(restOf(left), there), there);
  const settled = turnTo(picked, left);
  const asks = Math.max(turnTo(left, picked), settled - ANSWERS);
  gesture(left, picked, asks, false);
  const answers = Math.max(settled, asks + ANSWERS);
  const over = gesture(picked, left, answers, true);
  const seen = Math.max(from + 0.1, asks - COMES_ROUND);
  draft.shot({ t: seen, kind: "player_close", subject: left.track.role, size: "waist" });
  draft.shot({
    t: Math.max(answers - 0.2, asks + FIRST_LOOK - 0.2),
    kind: "player_close",
    subject: picked.track.role,
    size: "waist",
  });
  return over;
};
