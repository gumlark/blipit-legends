import { readFileSync } from "node:fs";
import path from "node:path";
import { Texture, TextureLoader } from "three";
import { expect, it, vi } from "vitest";

import { REST_SKELETON } from "../../motion/skeleton";
import type { Level, PartGeometry } from "./assets";
import { loadCharacterAssets } from "./assets";
import { applyShapes } from "./shape";

const FOLDER = path.resolve(__dirname, "../../../public/broadcast/characters");
const SIDES = 12;
const BUILDS: Record<string, number>[] = [{}, { heavy: 1 }, { lean: 1 }];
const { thigh_l: hip, foot_l: ankle } = REST_SKELETON.bones;

/** Where the left leg's cloth is cut by a level plane, as x and z in metres. */
const cut = ({ index }: PartGeometry, position: Float32Array, y: number): number[][] => {
  const points: number[][] = [];
  for (let t = 0; t < index.length; t++) {
    const [a, b] = [index[t] * 3, index[t % 3 === 2 ? t - 2 : t + 1] * 3];
    const [from, to] = [position[a + 1], position[b + 1]];
    if (from === to || (from - y) * (to - y) > 0) continue;
    const part = (y - from) / (to - from);
    const at = (axis: number) =>
      position[a + axis] + part * (position[b + axis] - position[a + axis]);
    if (at(0) > 0) points.push([at(0), at(2)]);
  }
  return points;
};

/** How wide it looks from each side, half way round the leg. */
const widths = (points: number[][]): number[] =>
  Array.from({ length: SIDES }, (_, side) => {
    const angle = (Math.PI * side) / SIDES;
    const across = points.map(([x, z]) => x * Math.cos(angle) + z * Math.sin(angle));
    return Math.max(...across) - Math.min(...across);
  });

it("keeps legs round from every side, however far away the player is", async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(FOLDER, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  const options = { quality: "high", baseUrl: "/", faces: ["male-adult-01"] } as const;
  const { levels } = await loadCharacterAssets({ ...options, faces: [...options.faces] });
  const near = levels.get("near")!;
  for (const level of ["mid", "far"] satisfies Level[])
    for (const name of ["pants", "pants_high"] as const)
      for (const build of BUILDS) {
        const [simple, full] = [levels.get(level)!, near].map((parts) => {
          const part = parts.get(name)!;
          const { position } = applyShapes(part, build);
          return (y: number) => widths(cut(part, position, y));
        });
        // High pants end below the knee, with a hem that is drawn together.
        const bottom = name === "pants" ? ankle.position[1] + 0.03 : 0.5;
        for (let y = bottom; y < hip.position[1] - 0.15; y += 0.03) {
          const wanted = full(y);
          simple(y).forEach((width, side) => {
            const seen = `${level} ${name} ${JSON.stringify(build)} ${y.toFixed(2)} m up, side ${side}`;
            expect(width / wanted[side], seen).toBeGreaterThan(0.65);
            expect(width / wanted[side], seen).toBeLessThan(1.3);
          });
        }
      }
});
