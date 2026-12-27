import type * as Adapter from "./engineAdapter";
import type { NewEngine } from "./context/newEngine";

/** A tester must opt in on a local or protected staging page. Never put a mode in a player's save. */
export function trialEnabled(
  { hostname, search }: Pick<Location, "hostname" | "search">,
  read: () => Storage,
): boolean {
  if (!["localhost", "127.0.0.1", "staging.legends.blipit.net"].includes(hostname)) return false;
  const key = "blipit:trial:contacts";
  const option = new URLSearchParams(search).get("physics");
  try {
    const storage = read();
    if (option === "rapier") storage.setItem(key, "rapier");
    if (option === "off") storage.removeItem(key);
    return storage.getItem(key) === "rapier";
  } catch {
    return false;
  }
}

export const inPhysicsTrial =
  typeof window !== "undefined" && trialEnabled(window.location, () => window.sessionStorage);

/** Both the live and CPU games wait for the same adapter. No engine is chosen by a network race. */
export async function prepareEngine(
  adapter: typeof Adapter,
  enabled = inPhysicsTrial,
): Promise<NewEngine> {
  if (!enabled) return adapter.newEngine;
  const { loadPhysics } = await import("@gumlark/blipit-physics");
  return adapter.engineFor(await loadPhysics());
}
