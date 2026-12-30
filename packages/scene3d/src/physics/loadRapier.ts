import type { Rapier } from "./rapier";

/**
 * Fetches and starts Rapier. The game's engine starts it in the same way, so that there is only
 * ever one copy: a second start would replace the first under the worlds that are in it.
 */
const loadRapier = async (): Promise<Rapier> => {
  const { loadPhysics } = await import("@gumlark/blipit-physics");
  await loadPhysics();
  return (await import("@dimforge/rapier3d-compat")).default;
};

/**
 * Lets hair and the big net move by physics as soon as those are here. Until then, or without, they
 * do as before.
 */
export const bringPhysics = async (
  ...into: readonly { usePhysics?(rapier: Rapier): void }[]
): Promise<void> => {
  try {
    if (!into.some(({ usePhysics }) => usePhysics)) return;
    const rapier = await loadRapier();
    for (const one of into) one.usePhysics?.(rapier);
  } catch (error) {
    console.warn("[broadcast] Hair and the net do without physics:", error);
  }
};
