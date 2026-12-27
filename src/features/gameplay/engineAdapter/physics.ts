import type { BatPhysics, BodyMeasurements, BodyResponse } from "@blipit/engine";

let cached: BatPhysics | undefined;

/** Reading a profile must never start a second solver or load WASM on a menu. */
export const currentMovement = (fit?: BodyMeasurements) =>
  (fit && cached?.bodyFor ? cached.bodyFor(fit) : cached?.body)?.rig;

const bounded = (value: number | undefined, low: number, high: number, fallback: number) =>
  value !== undefined && Number.isFinite(value) ? Math.max(low, Math.min(value, high)) : fallback;

/** Keep a couple of rosters at most. Key by dimensions, never a player ID:
 * changing a look must invalidate the response even in the same session. */
function profiles(build: (fit: BodyMeasurements) => BodyResponse) {
  const recent = new Map<string, BodyResponse>();
  return (fit: BodyMeasurements) => {
    const heightCm = bounded(fit.heightCm, 160, 215, 183);
    const weightKg = bounded(fit.weightKg, 45, 180, 84);
    const bulk = bounded(fit.bulk, -1, 1, 0);
    const softness = bounded(fit.softness, 0, 0.8, 0);
    const key = [heightCm, weightKg, bulk, softness].join("/");
    const existing = recent.get(key);
    if (existing) return existing;
    const response = build({ heightCm, weightKg, bulk, softness });
    if (recent.size >= 64) recent.delete(recent.keys().next().value!);
    recent.set(key, response);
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
      physics.bodyFor(player.physical);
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
    { bodyResponse },
  ] = await Promise.all([
    import("@gumlark/blipit-physics"),
    import("./tagArm"),
    import("@dimforge/rapier3d-compat"),
    import("./bodyRig"),
    import("@blipit/engine"),
  ]);
  const solver = await loadPhysics();
  const bodyFor = profiles((fit) => bodyResponse(buildBodyRig(rapier, fit)));
  return (cached ??= {
    tagArm: buildTagArm(rapier),
    body: bodyFor({}),
    bodyFor,
    sweepSphereCapsule: (input) => solver.sweepSphereCapsule(input),
  });
}
