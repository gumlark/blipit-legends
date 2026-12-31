// Explicit local rehearsal only. Normal builds and CI still use the bundled implementation.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ConfigEnv } from "vite";

import broadcast from "../../../packages/broadcast/vitest.config";
import game from "../../../vite.config";

const here = dirname(fileURLToPath(import.meta.url));
const recorded = resolve(here, "../../../packages/broadcast/src/booth/recorded");
const modules = new Set(["library", "engine"].map((name) => resolve(recorded, name)));
export default async (env: ConfigEnv) => {
  const config = process.env.VITEST ? broadcast : await game(env);
  return {
    ...config,
    plugins: [
      {
        name: "packed-announcers",
        enforce: "pre" as const,
        resolveId(source: string, importer?: string) {
          if (!importer || !source.startsWith(".")) return;
          if (modules.has(resolve(dirname(importer), source))) return resolve(here, "shared.ts");
        },
      },
      ...(config.plugins ?? []),
    ],
  };
};
