import common from "../../../packages/broadcast/vitest.config";
import { fileURLToPath } from "node:url";

// Keep this diagnostic out of the app, production bundle and normal test selection.
export default {
  ...common,
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: {
    ...common.test,
    include: ["park.probe.mjs"],
    coverage: { enabled: false },
  },
};
