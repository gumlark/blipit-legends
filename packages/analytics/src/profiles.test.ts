import { describe, expect, it, vi } from "vitest";

import { chooserDisclosed, profilesEnabled, requiresClearance } from "./profiles";

describe("browser profile release clearance", () => {
  it("leaves the previous reporting mode and chooser permission unchanged before rollout", () => {
    expect(requiresClearance()).toBe(false);
    expect(chooserDisclosed()).toBe(false);
    expect(profilesEnabled()).toBe(false);
  });
  it("rejects corrupt, future or stale cleanup receipts at the exact boundary", () => {
    const now = Date.UTC(2026, 11, 31);
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      expect(profilesEnabled(NaN)).toBe(false);
      expect(profilesEnabled(now + 1)).toBe(false);
      expect(profilesEnabled(now)).toBe(true);
      expect(profilesEnabled(now - 48 * 3600000 + 1)).toBe(true);
      expect(profilesEnabled(now - 48 * 3600000)).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });
});
