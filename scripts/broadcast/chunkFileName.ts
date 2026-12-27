import { createHash } from "node:crypto";

interface Chunk {
  moduleIds: readonly string[];
  facadeModuleId: string | null;
}

const normalize = (id: string): string => id.replaceAll("\\", "/");

/** Rollup can combine a required dependency with a small piece of the
 * renderer. Its generated name and grouping can differ across machines.
 * Only follow static edges. Opening TV must remain a separate download. */
export const startupModules = (
  ids: Iterable<string>,
  info: (id: string) => { importedIds: readonly string[] } | null,
) => {
  const pending = Array.from(ids).filter((id) => /\/src\/startGame\.tsx$/.test(normalize(id)));
  const required = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (required.has(id)) continue;
    required.add(id);
    for (const dep of info(id)?.importedIds ?? []) pending.push(dep);
  }
  return required;
};

export const chunkFileName = (
  { moduleIds, facadeModuleId }: Chunk,
  startup?: ReadonlySet<string>,
): string => {
  const has = (part: RegExp) => moduleIds.some((id) => part.test(normalize(id)));
  if (has(/\/node_modules\/@dimforge\/rapier3d-compat\//)) return "assets/physics/rapier-[hash].js";
  if (has(/\/node_modules\/@gumlark\/blipit-physics\//)) return "assets/[name]-[hash].js";
  // The game boots after the progress lock is acquired, including on a first offline reload.
  if (has(/\/src\/startGame\.tsx$/)) return "assets/[name]-[hash].js";
  // Classic needs the writer offline even when Rollup shares a 3D utility with it.
  if (has(/\/packages\/broadcast\/src\/booth\/(writer|classic)\//))
    return "assets/[name]-[hash].js";
  // Re-exports on a barrel may appear in the source graph before tree shaking.
  // Never pull the TV screen or Three into the first install for those edges.
  if (has(/\/node_modules\/three\/|\/packages\/broadcast\/src\/components\/BroadcastStage\//))
    return "assets/broadcast/[name]-[hash].js";
  if (
    has(/\/packages\/(scene3d|broadcast)\/src\/renderer\//) &&
    !moduleIds.some((id) => startup?.has(id))
  )
    return "assets/broadcast/[name]-[hash].js";
  if (facadeModuleId && normalize(facadeModuleId).includes("/engineAdapter/index."))
    return "assets/engineAdapter-[hash].js";
  if (has(/\/node_modules\/posthog-js\//)) return "assets/recording/[name]-[hash].js";
  return "assets/[name]-[hash].js";
};

// Rapier compat includes its WASM in the module. Keep Workbox's 2 MiB limit everywhere else.
export const MAX_RAPIER_BYTES = 5 * 1024 * 1024;
const RAPIER = /^assets\/physics\/rapier-[\w-]+\.js$/;

/** A missing module or a server returning the app shell must never produce an offline-ready game. */
export const precacheWithPhysics = <T extends { url: string; size: number }>(
  entries: T[],
  read: (url: string) => Uint8Array,
) => {
  const modules = entries.filter(({ url }) => RAPIER.test(url));
  if (modules.length !== 1) throw new Error("Expected one Rapier module in the game precache");
  const manifest = entries.map((entry) => {
    const physics = entry === modules[0];
    if (entry.size > (physics ? MAX_RAPIER_BYTES : 2 * 1024 * 1024))
      throw new Error(`Too large for the game precache: ${entry.url}`);
    if (!physics) return entry;
    const digest = createHash("sha384").update(read(entry.url)).digest("base64");
    return { ...entry, integrity: `sha384-${digest}` };
  });
  return { manifest };
};
