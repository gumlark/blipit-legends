import { resolve } from "node:path";
import { build } from "vite";

// Native bundler plugins need to run in Node, outside Vitest's VM.
const result = await build({
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  resolve: { alias: { "@feat": resolve("src/features"), "@shared": resolve("src/shared") } },
  build: {
    write: false,
    minify: false,
    reportCompressedSize: false,
    rollupOptions: { input: resolve("packages/broadcast/src/director/planPlays.worker.ts") },
  },
});
if (!("output" in result)) throw new Error("Expected one planner build");

const modules = [];
for (const chunk of result.output) {
  if (chunk.type !== "chunk") continue;
  for (const [id, part] of Object.entries(chunk.modules)) {
    if (!part.renderedLength) continue;
    const file = id.replaceAll("\\", "/").split("/packages/").at(-1);
    if (file?.startsWith("engine/") || file?.startsWith("physics/")) {
      modules.push({ file, exports: part.renderedExports, entry: chunk.isEntry });
    }
  }
}
console.log(JSON.stringify(modules));
