/**
 * Tests for src/features/gameplay/constants/pitchTypes.ts
 */
import { describe, expect, it } from "vitest";

import type { PitchType } from "./pitchTypes";
import { pitchName } from "./pitchTypes";

describe("pitchName", () => {
  it("returns human-readable display names", () => {
    expect(pitchName("fastball")).toBe("Fastball");
    expect(pitchName("curveball")).toBe("Curveball");
    expect(pitchName("slider")).toBe("Slider");
    expect(pitchName("changeup")).toBe("Changeup");
  });
});
