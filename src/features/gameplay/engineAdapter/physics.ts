import type { Ballpark, BatPhysics, BodyMeasurements, BodyResponse } from "@blipit/engine";
import type { Place } from "@blipit/physics";

let cached: BatPhysics | undefined;

/** Reading a profile must never start a second solver or load WASM on a menu. */
export const currentMovement = (fit?: BodyMeasurements) =>
  (fit && cached?.bodyFor ? cached.bodyFor(fit) : cached?.body)?.rig;

const bounded = (value: number | undefined, low: number, high: number, fallback: number) =>
  value !== undefined && Number.isFinite(value) ? Math.max(low, Math.min(value, high)) : fallback;

/** A simulation only needs seven numbers per build. Retain those through
 * a league rotation without keeping thousands of animation clips alive.
 * Both caches use exact dimensions, so edits never reuse an old response. */
export function profiles(build: (fit: BodyMeasurements) => BodyResponse) {
  const responses = new Map<string, BodyResponse>();
  const clips = new Map<string, BodyResponse["rig"]>();
  function remember(key: string, rig: BodyResponse["rig"]) {
    if (clips.size >= 64) clips.delete(clips.keys().next().value!);
    clips.set(key, rig);
    return rig;
  }
  return (fit: BodyMeasurements) => {
    const heightCm = bounded(fit.heightCm, 160, 215, 183);
    const weightKg = bounded(fit.weightKg, 45, 180, 84);
    const bulk = bounded(fit.bulk, -1, 1, 0);
    const softness = bounded(fit.softness, 0, 0.8, 0);
    const key = [heightCm, weightKg, bulk, softness].join("/");
    const existing = responses.get(key);
    if (existing) return existing;
    const dimensions = { heightCm, weightKg, bulk, softness };
    const { rig, ...support } = build(dimensions);
    remember(key, rig);
    const response = {
      ...support,
      // A broadcast can revisit a build after its poses were evicted.
      get rig() {
        return clips.get(key) ?? remember(key, build(dimensions).rig);
      },
    };
    if (responses.size >= 2048) responses.delete(responses.keys().next().value!);
    responses.set(key, response);
    return response;
  };
}

/** Complete one player at a time during game loading. A cold synchronous
 * roster solve would otherwise land inside the first live play or replay.
 * Keep hot lookups in the same slice, and allow unmount to stop the work. */
export async function prepareBodies(
  physics: BatPhysics,
  rosters: readonly Record<string, { physical?: BodyMeasurements }>[],
  active: () => boolean,
  yieldFrame: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, 0)),
  now: () => number = () => performance.now(),
) {
  if (!physics.bodyFor) return;
  let start = now();
  for (const roster of rosters) {
    for (const player of Object.values(roster)) {
      if (!active()) return;
      if (!player.physical) continue;
      void physics.bodyFor(player.physical).rig;
      if (now() - start >= 8) {
        await yieldFrame();
        start = now();
      }
    }
  }
}

/** Live games, simulations and the benchmark all use one port. Only cache
 * successful loads, so opening a game can retry after an offline failure. */
export async function loadGamePhysics(): Promise<BatPhysics> {
  if (cached) return cached;
  const [
    { loadPhysics },
    { buildTagArm },
    { default: rapier },
    { buildBodyRig },
    { baseball, bodyResponse, placeOf },
    { flyBall, flyInto, meet, strike, wall },
  ] = await Promise.all([
    import("@gumlark/blipit-physics"),
    import("./tagArm"),
    import("@dimforge/rapier3d-compat"),
    import("./bodyRig"),
    import("@blipit/engine"),
    import("@blipit/physics"),
  ]);
  const solver = await loadPhysics();
  const bodyFor = profiles((fit) => bodyResponse(buildBodyRig(rapier, fit)));
  /** The engine's ballpark as things to strike. It hands over the same park for a whole game. */
  const things = new WeakMap<object, Place>();
  const placeFor = (park?: Ballpark): Place => {
    const place = placeOf(park);
    let built = things.get(place);
    if (!built) {
      const walls = place.walls.map(({ id, kind, ...line }) => wall({ id, kind }, line));
      things.set(place, (built = { ...place, things: [...walls, ...place.things] }));
    }
    return built;
  };
  return (cached ??= {
    tagArm: buildTagArm(rapier),
    body: bodyFor({}),
    bodyFor,
    flyBall: ({ weather, people = [], movers, ...start }, see) => {
      const place = placeFor(weather?.park);
      const things = [...place.things, ...people];
      flyBall(rapier, baseball(weather), start, { ...place, things }, see, movers);
    },
    strike: (ball, met, bat) => strike(rapier, ball, met, bat),
    flyInto: (ball, met, glove, after) => flyInto(rapier, ball, met, glove, after),
    meet: (a, b, seconds) => meet(rapier, a, b, seconds),
    sweepSphereCapsule: (input) => solver.sweepSphereCapsule(input),
  });
}
