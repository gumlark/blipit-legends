import type { CharacterLibrary } from "../renderer/types";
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

/** Lets hair move by physics as soon as those are here. Until then, or without, it does as before. */
export const bringPhysics = async (library: CharacterLibrary): Promise<void> => {
  try {
    if (library.usePhysics) library.usePhysics(await loadRapier());
  } catch (error) {
    console.warn("[broadcast] Hair does without physics:", error);
  }
};
