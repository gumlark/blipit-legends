import type { Rapier } from "../physics/rapier";

let rapier: Rapier | null = null;
/** Hands in Rapier, already started. Before that nobody falls, and nothing comes off a head. */
export const handInRapier = (started: Rapier | null): void => {
  rapier = started;
};
export const startedRapier = (): Rapier | null => rapier;
