/**
 * Whether the new address has heard from the old one what is noted about this player: "Don't count
 * me", a "No thanks" and the visit dates. Kept small: every page asks it while it starts.
 */
const TOLD = "blipit:old-address-told";

export const wasTold = (): boolean => {
  try {
    return localStorage.getItem(TOLD) !== null;
  } catch {
    return false;
  }
};

export const noteTold = (): void => {
  try {
    localStorage.setItem(TOLD, String(Date.now()));
  } catch {
    // Without storage it asks at every visit.
  }
};

const NEW_ADDRESSES = ["legends.blipit.net", "staging.legends.blipit.net"];

/**
 * Null where nothing has to wait. On a new address that hasn't heard yet, asks the old one and
 * resolves to whether it has heard. Without that nothing may be counted on this visit.
 */
export function beforeCounting(): Promise<boolean> | null {
  if (!NEW_ADDRESSES.includes(window.location.hostname) || wasTold()) return null;
  return import("./oldAddress")
    .then(async ({ askOldAddress }) => {
      const address = askOldAddress();
      if (!address) return false;
      await address.played;
      address.close();
      // A version there from before this says whether it has games, and nothing about the player.
      return wasTold();
    })
    .catch(() => false);
}
