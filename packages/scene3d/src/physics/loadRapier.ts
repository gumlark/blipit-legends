import type { CharacterLibrary } from "../renderer/types";
import type { Rapier } from "./rapier";

/**
 * Fetches and starts Rapier. The game's engine starts the same copy, so that whoever comes second
 * waits for nothing.
 */
const loadRapier = async (): Promise<Rapier> => {
  const { default: rapier } = await import("@dimforge/rapier3d-compat");
  await rapier.init();
  return rapier;
};

/** Lets hair move by physics as soon as those are here. Until then, or without, it does as before. */
export const bringPhysics = async (library: CharacterLibrary): Promise<void> => {
  try {
    if (library.usePhysics) library.usePhysics(await loadRapier());
  } catch (error) {
    console.warn("[broadcast] Hair does without physics:", error);
  }
};
