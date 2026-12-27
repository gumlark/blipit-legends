import type { BatPhysics } from "@blipit/engine";

let cached: BatPhysics | undefined;

/** Live games, simulations and the benchmark all use one port. Only cache
 * successful loads, so opening a game can retry after an offline failure. */
export async function loadGamePhysics(): Promise<BatPhysics> {
  if (cached) return cached;
  const [{ loadPhysics }, { buildTagArm }, { default: rapier }] = await Promise.all([
    import("@gumlark/blipit-physics"),
    import("./tagArm"),
    import("@dimforge/rapier3d-compat"),
  ]);
  const solver = await loadPhysics();
  return (cached ??= {
    tagArm: buildTagArm(rapier),
    sweepSphereCapsule: (input) => solver.sweepSphereCapsule(input),
  });
}
