import path from "node:path";
import { gzipSync } from "node:zlib";

import { publicFiles } from "../../../packages/scene3d/vite/publicFiles.mjs";

const root = import.meta.dirname;
const repo = path.resolve(root, "../../..");

// The app never imports this entry. A separate, in-memory build can price the lazy import.
export default {
  root,
  publicDir: false,
  cacheDir: path.join(repo, ".cache/webgpu-pilot"),
  resolve: {
    alias: {
      // A shared dependency installation can link packages to a different checkout.
      // Compare this worktree's renderer, engine and assets on every backend.
      "@blipit/scene3d": path.join(repo, "packages/scene3d/src"),
      "@blipit/engine": path.join(repo, "packages/engine/src"),
      "@blipit/league": path.join(repo, "packages/league/src"),
      "@feat": path.join(repo, "src/features"),
      "@test": path.join(repo, "src/test"),
      "@shared": path.join(repo, "src/shared"),
      "@storage": path.join(repo, "src/storage"),
    },
    dedupe: ["three"],
  },
  server: { host: "127.0.0.1", fs: { allow: [repo] } },
  build: { write: false, target: "es2022" },
  plugins: [
    publicFiles(path.join(repo, "packages/scene3d/public")),
    {
      name: "pilot-bytes",
      generateBundle(_, bundle) {
        const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
        console.table(
          chunks.map(({ fileName, code, isDynamicEntry }) => ({
            fileName,
            isDynamicEntry,
            bytes: Buffer.byteLength(code),
            gzip: gzipSync(code).length,
          })),
        );
      },
    },
  ],
};
