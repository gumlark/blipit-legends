import { describe, expect, it } from "vitest";

import { netLoudness } from "./netLoudness";

describe("a ball into the net", () => {
  it("is louder the harder it comes, and never as loud as the bat", () => {
    const heard = [0, 10, 20, 30, 40, 90].map((speed) => netLoudness(speed));
    expect(heard).toEqual([...heard].sort((a, b) => a - b));
    expect(heard[0]).toBeGreaterThan(0.1);
    expect(heard[3]! / heard[1]!).toBeGreaterThan(1.8);
    expect(heard.at(-1)).toBeLessThan(0.9);
  });

  it("stays behind the crack of the bat when it comes right after it", () => {
    expect(netLoudness(40, 0.1)).toBeLessThan(0.25);
    expect(netLoudness(40, 0.5)).toBe(netLoudness(40));
  });
});
