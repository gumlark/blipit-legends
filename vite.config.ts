import { publicFiles } from "@blipit/scene3d/publicFiles";
import react from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "fs";
import path from "path";
import type { Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type ViteUserConfig } from "vitest/config";

import {
  chunkFileName,
  MAX_RAPIER_BYTES,
  precacheWithPhysics,
  startupModules,
} from "./scripts/broadcast/chunkFileName";
import { offlineList } from "./scripts/broadcast/offlineList";
import { buildStamp } from "./scripts/buildStamp";
import { LongestFirst } from "./scripts/longestFirst";
import { releasesIn } from "./scripts/release";

// Vite puts these into the game's code and into index.html.
process.env.VITE_APP_VERSION = buildStamp.version;
process.env.VITE_APP_SHA = buildStamp.sha;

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

/** Whether this is the Kiss3d trial's own preview (scripts/broadcast/kiss3d/README.md). */
const kiss3dPreview =
  process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "preview/pr-635";

/** Puts the Wasm that preview.sh built where live.mjs asks for it, outside every offline list. */
const kiss3dFiles = (): Plugin => ({
  name: "kiss3d-preview-files",
  apply: "build",
  generateBundle() {
    if (!kiss3dPreview) return;
    for (const file of ["first_base.js", "first_base_bg.wasm"]) {
      this.emitFile({
        type: "asset",
        fileName: `broadcast/kiss3d/${file}`,
        source: readFileSync(path.resolve(__dirname, "scripts/broadcast/kiss3d/pkg", file)),
      });
    }
  },
});

let startup: ReadonlySet<string>;

export default defineConfig(({ command, mode }) => ({
  root: "src",
  publicDir: path.resolve(__dirname, "public"),
  build: {
    outDir: path.resolve(__dirname, "dist"),
    emptyOutDir: true,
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
    __KISS3D_TV__: JSON.stringify(
      kiss3dPreview || (command === "serve" && process.env.VITE_KISS3D_LIVE === "1"),
    ),
    __IS_VERCEL_BUILD__: JSON.stringify(process.env.VERCEL === "1"),
  },
  plugins: [
    react(),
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
          if (part.type !== "chunk" || part.fileName.startsWith("assets/broadcast/")) continue;
          const missing = part.imports.find((file) => file.startsWith("assets/broadcast/"));
          if (missing)
            this.error(`Offline chunk ${part.fileName} needs optional TV code ${missing}`);
        }
      },
    },
    publicFiles(),
    kiss3dFiles(),
    versionFile(),
    offlineList(path.resolve(__dirname, "dist")),
    VitePWA({
      strategies: "injectManifest",
      srcDir: ".",
      filename: "sw.ts",
      injectRegister: false,
      manifest: false,
      injectManifest: {
        rollupFormat: "es",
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
          "help/pagefind/**",
        ],
        globIgnores: [
          // 3D Broadcast is large and optional: sw.ts keeps it once someone has opened it.
          "assets/broadcast/**",
          // Only for players who say yes to being recorded, and useless offline.
          "assets/recording/**",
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
    // vmForks creates an isolated V8 VM context per test file, torn down after
    // each file completes. This allows the GC to reclaim RxDB / fake-indexeddb
    // memory between files and prevents heap accumulation across the 145-file
    // suite (the default "forks" pool retains module caches between files in the
    // same worker process, causing 4-6 GB heap growth on CI).
    pool: "vmForks",
    // Start a fresh worker once one holds this much. The default is a third of the machine's
    // memory, which on GitHub is more than Node allows a process, so workers died instead.
    poolOptions: { vmForks: { memoryLimit: "2GB" } },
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
      thresholds: {
        lines: 85,
        functions: 90,
        branches: 80,
        statements: 85,
      },
    },
  },
}));
