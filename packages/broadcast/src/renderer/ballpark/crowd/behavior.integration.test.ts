import "@blipit/scene3d/renderer/ballpark/crowd/inflate.testHelper";

import { publicFile } from "@blipit/scene3d/publicFiles";
import { CLIPS } from "@blipit/scene3d/renderer/ballpark/crowd/clips";
import { plainFaces } from "@blipit/scene3d/renderer/ballpark/crowd/faces";
import { parseCrowd } from "@blipit/scene3d/renderer/ballpark/crowd/library";
import { createWalkers, stepOf } from "@blipit/scene3d/renderer/ballpark/crowd/walkers";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const file = readFileSync(publicFile("broadcast/ballpark/crowd.bin"));
const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
const library = await parseCrowd(bytes, plainFaces(1));

describe("the crowd file", () => {
  it("has every pose the clips use, for bodies of falling detail", () => {
    for (const clip of Object.values(CLIPS)) {
      for (let t = 0; t < 12; t += 0.31) {
        const m = clip.play(t, (t * 0.37) % 1, t);
        expect(() => [library.pose(clip.home), library.pose(m.from), library.pose(m.to)]).not.toThrow(); // prettier-ignore
      }
    }
    expect(library.bodies).toHaveLength(17);
    for (const { levels } of library.bodies) {
      const sizes = levels.map((g) => g.index!.count);
      expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    }
    expect(file.byteLength).toBeLessThan(5_000_000);
  });

  it("rejects anything else", async () => {
    await expect(parseCrowd(new ArrayBuffer(4), plainFaces(1))).rejects.toThrow("Not a crowd file");
    expect(() => library.pose("moonwalk")).toThrow("moonwalk");
  });

  it("has every pose of the people who walk up and down the aisles", () => {
    const poses = new Set<string>();
    for (const walker of createWalkers(5, 1).slice(0, 8))
      for (let t = 0; t < 200; t += 0.25) {
        const { from, to } = stepOf(walker, t);
        poses.add(from).add(to);
      }
    expect(poses.size).toBeGreaterThan(2);
    for (const pose of poses) expect(() => library.pose(pose)).not.toThrow();
  });
});
