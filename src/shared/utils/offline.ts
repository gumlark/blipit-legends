import type { Reporter } from "@blipit/analytics";
import { createOfflineQueue } from "@gumlark/blipit-core/offline";

const marker = "blipit:offlineRevision";
const database = "blipit:offline:legends";

// The two addresses share the answer but have separate databases. An address
// may miss a complete off/on cycle. Never open its old rows under a new choice.
export function connectOffline(owner: Reporter) {
  if (!owner.offlineGrant || owner.environment !== "production" || owner.isTest) return;
  let closed = false;
  let queue: ReturnType<typeof createOfflineQueue> | undefined;
  const current = () =>
    !closed && window.blipitReport === owner ? owner.offlineGrant?.() : undefined;
  const grant = () => {
    const value = current();
    return value && localStorage.getItem(marker) === String(value.revision) ? value : undefined;
  };
  const purge = () => {
    try {
      localStorage.removeItem(marker);
    } catch {
      /* Storage unavailable. */
    }
    void queue?.forget().catch(() => undefined);
  };
  const sync = async () => {
    if (closed || window.blipitReport !== owner) return;
    if (!current() && !localStorage.getItem(marker)) return;
    if (!queue)
      queue = createOfflineQueue({
        app: "legends",
        token: owner.project.token,
        grant,
        canDeliver: () => {
          if (window.blipitReport !== owner || !owner.canSend()) return false;
          const id = owner.browserProfileId?.();
          return !!id && id === grant()?.browserId;
        },
      });
    const active = queue;
    if (!current()) {
      purge();
      return;
    }
    if (!grant()) {
      await navigator.locks.request(marker, async () => {
        const next = current();
        if (!next || grant()) return;
        await active.forget();
        // Core cleanup is best effort. Never sign off a blocked deletion.
        if ((await indexedDB.databases()).some((db) => db.name === database)) return;
        const live = current();
        if (live?.revision === next.revision && live.browserId === next.browserId)
          localStorage.setItem(marker, String(next.revision));
      });
    }
    if (grant()) await active.flush();
  };
  const refresh = () => {
    void sync().catch(() => undefined);
  };
  owner.flushOffline = refresh;
  owner.purgeOffline = purge;
  for (const event of ["focus", "pageshow", "storage", "online"])
    window.addEventListener(event, refresh);
  refresh();
  const track: ReturnType<typeof createOfflineQueue>["track"] = (name, details) => {
    try {
      if (!grant()) {
        refresh();
        return;
      }
      queue?.track(name, details);
    } catch {
      /* Never interrupt gameplay. */
    }
  };
  return {
    owner,
    track,
    close() {
      closed = true;
      for (const event of ["focus", "pageshow", "storage", "online"])
        window.removeEventListener(event, refresh);
      delete owner.flushOffline;
      delete owner.purgeOffline;
      queue?.close();
    },
  };
}
