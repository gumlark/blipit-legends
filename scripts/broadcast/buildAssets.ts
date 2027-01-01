import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

import { MAX_RAPIER_BYTES } from "./chunkFileName";

// Keep Vite's default for new chunks. These five outputs include bundled models,
// renderer code or inline WASM. Revisit their budgets when the split changes.
export const chunkBudget = (file: string): number => {
  if (/^assets\/physics\/rapier-[\w-]+\.js$/.test(file)) return MAX_RAPIER_BYTES;
  if (/^assets\/headgear-[\w-]+\.js$/.test(file)) return 660_000;
  if (/^assets\/broadcast\/previewTV-[\w-]+\.js$/.test(file)) return 700_000;
  if (/^assets\/broadcast\/characters-[\w-]+\.js$/.test(file)) return 970_000;
  if (/^assets\/WebGPUAdvice-[\w-]+\.js$/.test(file)) return 990_000;
  return 500_000;
};

// Rapier compat passes embedded bytes to wasm-bindgen. Its unused default
// URL is not an asset. Leave any future non-inline distribution to Vite.
export const inlineRapier = () =>
  ({
    name: "inline-rapier",
    apply: "build",
    enforce: "pre",
    load: {
      filter: { id: /\/@dimforge\/rapier3d-compat\/rapier\.mjs$/ },
      handler(this: void, id) {
        const code = readFileSync(id, "utf8");
        if (!code.includes('"AGFzbQE')) return;
        return code.replace(
          'new URL("rapier_wasm3d_bg.wasm",import.meta.url)',
          'new URL(/* @vite-ignore */ "rapier_wasm3d_bg.wasm",import.meta.url)',
        );
      },
    },
  }) satisfies Plugin;
