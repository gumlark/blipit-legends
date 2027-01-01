import { expect, it, vi } from "vitest";

import { track } from "./analytics/events";
import { broadcastSupport, canRun3D } from "./support";

vi.mock("./analytics/events", () => ({ track: vi.fn<typeof track>() }));

it("checks the player picker silently and reports unsupported 3D once on entry", () => {
  vi.stubGlobal("WebGL2RenderingContext", undefined);
  try {
    expect(canRun3D()).toBe(false);
    expect(track).not.toHaveBeenCalled();
    expect(broadcastSupport()).toContain("WebGL 2");
    expect(broadcastSupport()).toContain("WebGL 2");
    expect(track).toHaveBeenCalledExactlyOnceWith("broadcast_unsupported");
  } finally {
    vi.unstubAllGlobals();
  }
});
