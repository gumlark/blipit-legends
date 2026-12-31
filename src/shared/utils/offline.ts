import type { Reporter } from "@blipit/analytics";
import { createOfflineQueue } from "@gumlark/blipit-core/offline";

// No production grant writer until the separate offline disclosure and UI are approved.
const released = () => false;

export function connectOffline(owner: Reporter, enabled = released()) {
  if (!enabled || !owner.offlineGrant || owner.environment !== "production" || owner.isTest) return;
  try {
    const queue = createOfflineQueue({
      app: "legends",
      token: owner.project.token,
      grant: () => (window.blipitReport === owner ? owner.offlineGrant?.() : undefined),
    });
    owner.purgeOffline = () => {
      void queue.forget().catch(() => undefined);
    };
    return {
      owner,
      track: queue.track,
      close: () => {
        delete owner.purgeOffline;
        queue.close();
      },
    };
  } catch {
    return;
  }
}
