import { publicFiles } from "@blipit/scene3d/publicFiles";
import react from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "fs";
import path from "path";
import type { Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type ViteUserConfig } from "vitest/config";

import { chunkBudget, inlineRapier } from "./scripts/broadcast/buildAssets";
import {
  chunkFileName,
  MAX_RAPIER_BYTES,
  precacheWithPhysics,
  startupModules,
} from "./scripts/broadcast/chunkFileName";
import { offlineList } from "./scripts/broadcast/offlineList";
import { buildStamp } from "./scripts/buildStamp";
import { LONG_WITHOUT_CONTEXT, LongestFirst } from "./scripts/longestFirst";
import { releasesIn } from "./scripts/release";
import { migrationManifests, variantFiles } from "./src/shared/utils/migrationManifest";

// Vite puts these into the game's code and into index.html.
process.env.VITE_APP_VERSION = buildStamp.version;
process.env.VITE_APP_SHA = buildStamp.sha;
process.env.VITE_APP_PULL_REQUEST = buildStamp.pullRequest ?? "";
process.env.VITE_BUILD_COMMIT = buildStamp.build.commit ?? "unknown";
process.env.VITE_BUILD_CHANNEL = buildStamp.build.channel;
process.env.VITE_BUILD_DEPLOYMENT = buildStamp.build.deployment ?? "unknown";
process.env.VITE_BUILD_BRANCH = buildStamp.build.branch ?? "unknown";

/** Serves the built help pages in `vite dev`, which otherwise ignores folders in `public/`. */
const helpPagesInDev = (): Plugin => ({
  name: "help-pages-in-dev",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const [pathname] = (req.url ?? "").split("?");
      const page = `${pathname}index.html`;
      if (
        pathname.startsWith("/help/") &&
        pathname.endsWith("/") &&
        existsSync(path.join(server.config.publicDir, page))
      ) {
        req.url = page;
      }
      next();
    });
  },
});

/** How many releases an old copy of the game can read about. The help has them all. */
const RECENT_RELEASES = 10;

/** Says which release an address serves, and what is new in it and the ones before. */
const versionFile = (): Plugin => ({
  name: "version-file",
  apply: "build",
  generateBundle() {
    const changelog = readFileSync(path.resolve(__dirname, "CHANGELOG.md"), "utf8");
    const releases = releasesIn(changelog).slice(0, RECENT_RELEASES);
    this.emitFile({
      type: "asset",
      fileName: "version.json",
      source: `${JSON.stringify({ ...buildStamp, releases })}\n`,
    });
  },
});

let startup: ReadonlySet<string>;

export default defineConfig(({ mode }) => ({
  root: "src",
  publicDir: path.resolve(__dirname, "public"),
  build: {
    outDir: path.resolve(__dirname, "dist"),
    emptyOutDir: true,
    // Per-file checks below retain the 500 kB default for all other chunks.
    chunkSizeWarningLimit: MAX_RAPIER_BYTES / 1000,
    // PostHog reads these from the live site to show where in the code an error was. The code is
    // public anyway, and only an open developer console downloads them.
    sourcemap: true,
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, "src/index.html"),
        recovery: path.resolve(__dirname, "src/recover/index.html"),
      },
      output: {
        chunkFileNames: (chunk) => chunkFileName(chunk, startup),
        manualChunks(id) {
          const normalizedId = id.split(path.sep).join("/");
          if (
            normalizedId.includes("/node_modules/react/") ||
            normalizedId.includes("/node_modules/react-dom/") ||
            normalizedId.includes("/node_modules/react-is/")
          ) {
            return "react-vendor";
          }
          if (
            normalizedId.includes("/node_modules/rxdb/") ||
            normalizedId.includes("/node_modules/dexie/") ||
            normalizedId.includes("/node_modules/rxjs/") ||
            normalizedId.includes("/node_modules/mingo/")
          ) {
            return "rxdb-vendor";
          }
          if (normalizedId.includes("/node_modules/styled-components/")) {
            return "styled-vendor";
          }
          if (normalizedId.includes("/node_modules/@dnd-kit/")) {
            return "dnd-vendor";
          }
        },
      },
    },
  },
  worker: {
    // Skipped games run in a worker. Named and split like the page's code, its physics comes out as
    // the same file, so that a device downloads and keeps it once.
    format: "es",
    plugins: () => [inlineRapier()],
    rollupOptions: {
      output: { topLevelVar: true, chunkFileNames: (chunk) => chunkFileName(chunk, startup) },
    },
  },
  resolve: {
    alias: {
      "@storage": path.resolve(__dirname, "src/storage"),
      "@test": path.resolve(__dirname, "src/test"),
      "@feat": path.resolve(__dirname, "src/features"),
      "@feat/leagues": path.resolve(__dirname, "src/features/leagues"),
      "@shared": path.resolve(__dirname, "src/shared"),
    },
  },
  define: {
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? mode),
    __IS_VERCEL_BUILD__: JSON.stringify(process.env.VERCEL === "1"),
  },
  plugins: [
    react(),
    inlineRapier(),
    {
      name: "legends-migration-manifests",
      generateBundle() {
        const base = JSON.parse(
          readFileSync(path.resolve(__dirname, "public/manifest.webmanifest"), "utf8"),
        );
        const staging = JSON.parse(
          readFileSync(path.resolve(__dirname, "public/staging.webmanifest"), "utf8"),
        );
        for (const [fileName, manifest] of Object.entries(migrationManifests(base, staging))) {
          this.emitFile({ type: "asset", fileName, source: JSON.stringify(manifest) });
        }
      },
    },
    helpPagesInDev(),
    {
      name: "classic-static-imports",
      apply: "build",
      renderStart() {
        startup = startupModules(this.getModuleIds(), (id) => this.getModuleInfo(id));
      },
      // Validate the final static imports too. A rebuild may move a dependency
      // across chunk boundaries even if our source modules have not changed.
      generateBundle(_, bundle) {
        for (const part of Object.values(bundle)) {
          if (part.type !== "chunk") continue;
          const budget = chunkBudget(part.fileName);
          const bytes = Buffer.byteLength(part.code);
          if (bytes > budget) this.warn(`${part.fileName} is ${bytes} bytes (budget ${budget})`);
          if (part.fileName.startsWith("assets/broadcast/")) continue;
          const missing = part.imports.find((file) => file.startsWith("assets/broadcast/"));
          if (missing)
            this.error(`Offline chunk ${part.fileName} needs optional TV code ${missing}`);
        }
      },
    },
    publicFiles(),
    versionFile(),
    offlineList(path.resolve(__dirname, "dist")),
    VitePWA({
      strategies: "injectManifest",
      srcDir: ".",
      filename: "sw.ts",
      injectRegister: false,
      manifest: false,
      injectManifest: {
        // The browser registers sw.js as a classic worker. Bundle it as one script.
        rollupFormat: "iife",
        maximumFileSizeToCacheInBytes: MAX_RAPIER_BYTES,
        manifestTransforms: [
          (entries) =>
            precacheWithPhysics(entries, (url) => readFileSync(path.join(__dirname, "dist", url))),
        ],
        globPatterns: [
          "**/*.{js,css,html,woff2}",
          "images/**",
          "manifest.webmanifest",
          "staging.webmanifest",
          ...variantFiles,
          "help/pagefind/**",
        ],
        globIgnores: [
          // Signing in must reach the host even when the installed game is offline.
          "staging-sign-in.html",
          // 3D Broadcast is large and optional: sw.ts keeps it once someone has opened it.
          "assets/broadcast/**",
          // Only for players who say yes to being recorded, and useless offline.
          "assets/recording/**",
          // The help's copy of the PostHog client, which has nothing to send offline.
          "help/_astro/client.*.js",
          "**/*.worker-*.js",
          "broadcast/**",
          // Pagefind also writes ready-made search boxes, which the help does not use.
          "help/pagefind/*{ui,highlight}.*",
          "help/pagefind/wasm.unknown.*",
        ],
      },
    }),
  ] as ViteUserConfig["plugins"],
  test: {
    // Transform the optional browser entry in the test VM so SDK imports use its
    // intercepted transports and mocks, just as they do in the bundled app.
    server: { deps: { inline: ["@gumlark/blipit-core"] } },
    // vmForks creates an isolated V8 VM context per test file, torn down after
    // each file completes. This allows the GC to reclaim RxDB / fake-indexeddb
    // memory between files and prevents heap accumulation across the 145-file
    // suite (the default "forks" pool retains module caches between files in the
    // same worker process, causing 4-6 GB heap growth on CI).
    pool: "vmForks",
    // Start a fresh worker once one holds this much. The default is a third of the machine's
    // memory, which on GitHub is more than Node allows a process, so workers died instead.
    poolOptions: { vmForks: { memoryLimit: "2GB" } },
    poolMatchGlobs: LONG_WITHOUT_CONTEXT,
    // happy-dom is a lightweight DOM implementation that is significantly
    // faster and uses less memory than jsdom. It also makes window.location
    // fully configurable, which prevents the "Cannot redefine property:
    // location" errors that occur in jsdom when using the vmForks pool.
    environment: "happy-dom",
    // There is no server to load the in-game help's frame from.
    environmentOptions: { happyDOM: { settings: { disableIframePageLoading: true } } },
    globals: true,
    // The usual five seconds are too short for a complete game on GitHub's busy machines, where many
    // tests take 15 to 20 seconds and a slow machine twice that.
    testTimeout: 60_000,
    sequence: { sequencer: LongestFirst },
    setupFiles: [
      "@blipit/testing/setup/react-global",
      "@blipit/testing/setup/crypto-subtle",
      "./test/setup.ts",
      "./test/no3D.ts",
    ],
    coverage: {
      provider: "v8",
      // Patterns are relative to the vitest root, which is "src/" (set by
      // `root: "src"` above).  Do NOT prefix with "src/" — that would look
      // for src/src/** which never exists.
      include: ["**/*.{ts,tsx}"],
      exclude: [
        "index.tsx",
        "sw.ts",
        "test/**",
        "**/*.test.{ts,tsx}",
        "**/*.manual.ts",
        "../e2e/**",
        "../playwright.config.ts",
      ],
      // What the unit tests reach. Raise these when a change adds tests, and never lower them.
      // The goal is 85% of lines.
      thresholds: {
        lines: 82,
        functions: 83,
        branches: 90,
        statements: 82,
      },
    },
  },
}));
