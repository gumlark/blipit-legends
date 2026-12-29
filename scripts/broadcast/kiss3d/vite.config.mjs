import path from "node:path";
import { publicFiles } from "../../../packages/scene3d/vite/publicFiles.mjs";

const root = import.meta.dirname;
const repo = path.resolve(root, "../../..");
export default {
  root,
  publicDir: false,
  cacheDir: path.join(root, ".vite"),
  server: { host: "127.0.0.1", port: 5197, strictPort: true, fs: { allow: [repo] } },
  resolve: {
    alias: {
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
  plugins: [
    publicFiles(),
    {
      // These two factories are private on 6514eebf6. Expose them only to this
      // query in this development server, as in the later 7e8ce4546 reference.
      name: "pilot-field",
      enforce: "pre",
      transform(code, id) {
        if (
          id.endsWith("/ballpark/ground.ts?kiss3d") &&
          !code.includes("export const moundGeometry")
        )
          return code + "\nexport { basesGeometry, moundGeometry };";
      },
    },
  ],
};
