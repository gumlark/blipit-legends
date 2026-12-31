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
      canDeliver: () => {
        if (window.blipitReport !== owner || !owner.canSend()) return false;
        const id = owner.browserProfileId?.();
        return !!id && id === owner.offlineGrant?.()?.browserId;
      },
      grant: () => (window.blipitReport === owner ? owner.offlineGrant?.() : undefined),
    });
    owner.flushOffline = () => {
      void queue.flush().catch(() => undefined);
    };
    owner.purgeOffline = () => {
      void queue.forget().catch(() => undefined);
    };
    return {
      owner,
      track: queue.track,
      close: () => {
        delete owner.flushOffline;
        delete owner.purgeOffline;
        queue.close();
      },
    };
  } catch {
    return;
  }
}
