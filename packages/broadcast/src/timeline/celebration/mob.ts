import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance, yawToward } from "@blipit/scene3d/field/geometry";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { turnBy } from "@blipit/scene3d/timeline/sampling";

import type { ActorDraft } from "../actorDraft";
import { routeLength } from "../route";

/** Shoulder to shoulder, metres of ring per person. */
const ELBOW = 0.98;
const INNER = 1.05;
const ROW = 1.0;

/** Places in rings round a point, the inner ring first. */
export const rings = (count: number, middle: GroundPoint): GroundPoint[] => {
  const places: GroundPoint[] = [];
  for (let row = 0; places.length < count; row += 1) {
    const radius = INNER + row * ROW;
    const room = Math.floor((2 * Math.PI * radius) / ELBOW);
    const here = Math.min(room, count - places.length);
    for (let i = 0; i < here; i += 1) {
      const angle = ((i + row * 0.5) / here) * Math.PI * 2 + row;
      places.push([middle[0] + Math.sin(angle) * radius, middle[1] + Math.cos(angle) * radius]);
    }
  }
  return places;
};

/**
 * Gives each person the free place that is nearest, those with the shortest way first. Nobody gets
 * one where somebody of `standing` is already, such as a coach in his box.
 */
export const takePlaces = (
  people: readonly { actor: ActorDraft; t: number }[],
  middle: GroundPoint,
  standing: readonly GroundPoint[] = [],
): Map<ActorDraft, GroundPoint> => {
  // Each of them can be in the way of a few places at most.
  const free = rings(people.length + standing.length * 4, middle)
    .filter((place) => standing.every((other) => distance(place, other) > ELBOW * 0.8))
    .slice(0, people.length);
  const places = new Map<ActorDraft, GroundPoint>();
  const near = [...people].sort(
    (a, b) => distance(a.actor.where(a.t).at, middle) - distance(b.actor.where(b.t).at, middle),
  );
  for (const { actor, t } of near) {
    const { at } = actor.where(t);
    // The inner ring fills before anyone stands behind it.
    const inner = Math.min(...free.map((p) => Math.round(distance(p, middle) * 10)));
    const open = free.filter((p) => Math.round(distance(p, middle) * 10) === inner);
    const best = open.reduce((a, b) => (distance(b, at) < distance(a, at) ? b : a));
    free.splice(free.indexOf(best), 1);
    places.set(actor, best);
  }
  return places;
};

/** Metres outside their own place at which people go round a crowd, and radians between corners. */
const OUTSIDE = 0.8;
const CORNER = 0.6;

/** Round the outside of the crowd to a place at the back of it; none if the way there is open. */
export const roundCrowd = (
  from: GroundPoint,
  to: GroundPoint,
  middle: GroundPoint,
): GroundPoint[] => {
  const angleOf = (p: GroundPoint): number => Math.atan2(p[0] - middle[0], p[1] - middle[1]);
  const radius = distance(to, middle) + OUTSIDE;
  const far = distance(from, middle);
  if (far <= radius) return [];
  const turn = turnBy(angleOf(from), angleOf(to), 1) - angleOf(from);
  // He meets the ring where a line from him just touches it.
  const free = Math.acos(radius / far);
  if (Math.abs(turn) <= free) return [];
  const way = Math.sign(turn);
  const corners = Math.ceil((Math.abs(turn) - free) / CORNER);
  return Array.from({ length: corners }, (_, i) => {
    const angle = angleOf(from) + way * (free + ((Math.abs(turn) - free) * i) / corners);
    return [middle[0] + Math.sin(angle) * radius, middle[1] + Math.cos(angle) * radius];
  });
};

interface Party {
  middle: GroundPoint;
  from: number;
  until: number;
}

/** Up and down with the others from `t` until the party breaks up. */
export const jump = (actor: ActorDraft, t: number, until: number): void => {
  const vary = cosmeticFor(`jump:${actor.track.playerId}:${until}`);
  actor.loop("hop", t);
  actor.loop("stand", until + vary.range(-0.3, 0.3));
};

/** Jumping up and down on the spot brings somebody round bit by bit, never in one turn. */
export const turnRound = (
  actor: ActorDraft,
  { from, until, to }: { from: number; until: number; to: GroundPoint },
): void => {
  const { at, yaw } = actor.where(from);
  actor.track.path.push({ t: from, at, yaw }, { t: until, at, yaw: yawToward(at, to) });
};

/** `heroes` in the middle, everybody else round them, all jumping. Returns when it breaks up. */
export const mob = (
  heroes: readonly ActorDraft[],
  others: readonly ActorDraft[],
  { middle, from, until }: Party,
): number => {
  const places = takePlaces(
    others.map((actor) => ({ actor, t: from })),
    middle,
  );
  const join = (actor: ActorDraft, to: GroundPoint, pace: number): void => {
    const hero = heroes.includes(actor);
    // Whoever is keenest gets there first.
    const vary = cosmeticFor(`mob:${actor.track.playerId}:${from}`);
    const t0 = hero ? Math.max(from, actor.arrival) : from + vary.range(0, 0.7);
    const here = actor.where(t0).at;
    const via = [...(hero ? [] : roundCrowd(here, to, middle)), to];
    const t1 = t0 + routeLength([here, ...via]) / pace + 0.35;
    const yaw = hero ? undefined : yawToward(to, middle);
    actor.go({ t0, t1, via, yaw, from: actor.speedAt(t0 - 0.02) });
    jump(actor, Math.min(until - 0.5, hero ? t0 + 0.1 : t1 + 0.1), until);
  };
  heroes.forEach((hero, i) => join(hero, [middle[0] + i * 0.5, middle[1]], 2.4));
  others.forEach((actor) => join(actor, places.get(actor)!, 2.8));
  return until;
};
