import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { chunkFileName } from "../../scripts/broadcast/chunkFileName";

describe("broadcast chunk names", () => {
  it("precaches the Classic writer even when it shares a 3D utility", () => {
    expect(
      chunkFileName({
        moduleIds: [
          "C:\\project\\packages\\broadcast\\src\\booth\\writer\\index.ts",
          "C:\\project\\packages\\scene3d\\src\\renderer\\ballpark\\variety.ts",
        ],
        facadeModuleId: null,
      }),
    ).toBe("assets/[name]-[hash].js");
  });

  it("precaches the delayed game entry even if it includes a renderer utility", () => {
    expect(
      chunkFileName({
        moduleIds: [
          "/project/src/startGame.tsx",
          "/project/packages/scene3d/src/renderer/ballpark/variety.ts",
        ],
        facadeModuleId: "/project/src/startGame.tsx",
      }),
    ).toBe("assets/[name]-[hash].js");
  });

  it("keeps a 3D-only chunk out of the initial precache", () => {
    expect(
      chunkFileName({
        moduleIds: [
          join("/", "project", "packages", "scene3d", "src", "renderer", "scene", "index.ts"),
        ],
        facadeModuleId: null,
      }),
    ).toBe("assets/broadcast/[name]-[hash].js");
  });
});
