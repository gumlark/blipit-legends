import { readFileSync } from "node:fs";
import path from "node:path";
import { Matrix4, Ray, Texture, TextureLoader, Vector3 } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { REST_SKELETON, sampleMotion, solvePose } from "../../motion";
import type { MotionName } from "../../motion/types";
import { alongArm } from "./alongArm";
import { type CharacterAssets, type Level, loadCharacterAssets, type PartGeometry } from "./assets";
import { CharacterRig } from "./rig";
import { sewTogether, withoutShoulders } from "./sewing";
import { applyShapes } from "./shape";

const FOLDER = path.resolve("public/broadcast/characters");
const POSES: readonly (readonly [MotionName, number])[] = [
  ["stand", 0.2],
  ["bat_stance", 0.2],
  ["bat_swing", 0.4],
  ["bat_swing", 0.55],
  ["bat_swing", 0.8],
  ["pitch_sign_nod", 1.2],
  ["pitch_windup", 0.7],
  ["field_throw", 0.5],
  ["field_catch_high", 1],
  ["run", 0.4],
];
const BUILDS = {
  ordinary: {},
  heavy: { heavy: 0.6, power: 0.4 },
  strong: { power: 0.9 },
  lean: { lean: 0.8 },
};
/** Spots on a triangle, by how far they are toward its second and third corner. */
const SPOTS = [
  [0.33, 0.33],
  [0.1, 0.1],
  [0.8, 0.1],
  [0.1, 0.8],
] as const;

let assets: CharacterAssets;
beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(FOLDER, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  assets = await loadCharacterAssets({ quality: "high", baseUrl: "/", faces: ["male-adult-01"] });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const partOf = (level: Level, name: string) => assets.levels.get(level)!.get(name)!;
const cornersOf = (part: PartGeometry, t: number) => [0, 1, 2].map((k) => part.index[t + k]);
const along = (part: PartGeometry, i: number) =>
  alongArm(Math.abs(part.position[i * 3]), part.position[i * 3 + 1], part.position[i * 3 + 2]);

/** A part as it is drawn: every point and the way it faces. */
const drawn = (part: PartGeometry, build: Record<string, number>, bones: readonly Matrix4[]) => {
  const { position, normal } = applyShapes(part, build);
  const move = (values: Float32Array, turnOnly: boolean) =>
    Array.from({ length: part.count }, (_, i) => {
      const sum = new Vector3();
      for (let k = i * 4; k < i * 4 + 4; k++) {
        const from = new Vector3().fromArray(values, i * 3);
        const bone = bones[part.skinIndex[k]];
        if (turnOnly) from.transformDirection(bone);
        else from.applyMatrix4(bone);
        sum.addScaledVector(from, part.skinWeight[k]);
      }
      return sum;
    });
  return { at: move(position, false), facing: move(normal, true) };
};

const bonesIn = (motion: MotionName, t: number, side: "L" | "R"): Matrix4[] => {
  const rig = new CharacterRig();
  rig.apply(solvePose(sampleMotion(motion, t, { side, style: 0.5 }), REST_SKELETON));
  rig.root.updateMatrixWorld(true);
  return rig.skeleton.bones.map((bone, i) =>
    new Matrix4().multiplyMatrices(bone.matrixWorld, rig.skeleton.boneInverses[i]),
  );
};

/** Metres from a point to the shirt, straight ahead, or Infinity. */
const toShirt = (
  from: Vector3,
  way: Vector3,
  shirt: PartGeometry,
  at: Vector3[],
  triangles: number[],
) => {
  const ray = new Ray(from, way);
  const hit = new Vector3();
  let nearest = Infinity;
  for (const t of triangles) {
    const [a, b, c] = cornersOf(shirt, t).map((i) => at[i]);
    if (ray.intersectTriangle(a, b, c, false, hit)) nearest = Math.min(nearest, hit.distanceTo(from)); // prettier-ignore
  }
  return nearest;
};
const trianglesOf = (part: PartGeometry, wanted: (i: number) => boolean): number[] => {
  const found: number[] = [];
  for (let t = 0; t < part.index.length; t += 3) if (cornersOf(part, t).some(wanted)) found.push(t);
  return found;
};
const blend = (points: Vector3[], [a, b, c]: number[], [u, v]: readonly [number, number]) =>
  points[a]
    .clone()
    .multiplyScalar(1 - u - v)
    .addScaledVector(points[b], u)
    .addScaledVector(points[c], v);

/** What part of the outside of the neckband has the shirt right on top of it. */
const bandUnderShirt = (level: Level, build: Record<string, number>, bones: Matrix4[]): number => {
  const [band, shirt] = [partOf(level, "collar"), partOf(level, "jersey")];
  const [on, under] = [drawn(band, build, bones), drawn(shirt, build, bones)];
  const near = trianglesOf(
    shirt,
    (i) => Math.abs(shirt.position[i * 3]) < 0.14 && shirt.position[i * 3 + 1] > 1.38,
  );
  let [all, hidden] = [0, 0];
  for (let t = 0; t < band.index.length; t += 3) {
    const corners = cornersOf(band, t);
    const [i] = corners;
    const outward = [0, 2].reduce((n, k) => n + band.normal[i * 3 + k] * band.position[i * 3 + k], 0); // prettier-ignore
    if (outward < 0.02) continue;
    for (const spot of SPOTS) {
      all++;
      const way = blend(on.facing, corners, spot).normalize();
      if (toShirt(blend(on.at, corners, spot), way, shirt, under.at, near) < 0.025) hidden++;
    }
  }
  return hidden / all;
};

/** What part of the arm that belongs in a sleeve has come out through it. */
const armThroughSleeve = (level: Level, build: Record<string, number>, bones: Matrix4[]) => {
  const [arm, shirt] = [partOf(level, "arm"), partOf(level, "jersey")];
  const [inside, sleeve] = [drawn(arm, build, bones), drawn(shirt, build, bones)];
  const near = trianglesOf(shirt, (i) => along(shirt, i) > 0.15);
  let [all, out] = [0, 0];
  for (let t = 0; t < arm.index.length; t += 3) {
    const corners = cornersOf(arm, t);
    const [a, b, c] = corners.map((i) => along(arm, i));
    if (Math.min(a, b, c) < 0) continue;
    for (const spot of SPOTS) {
      if (a + (b - a) * spot[0] + (c - a) * spot[1] > 0.81) continue;
      all++;
      const from = blend(inside.at, corners, spot);
      const way = blend(inside.facing, corners, spot).normalize();
      const ahead = toShirt(from, way, shirt, sleeve.at, near);
      if (ahead > 0.06 && toShirt(from, way.negate(), shirt, sleeve.at, near) < 0.03) out++;
    }
  }
  return out / all;
};

/** At the coarsest level, a sleeve of a few flat pieces can't hide every arm behind a back. */
const mostOut = (level: Level, motion: MotionName): number =>
  level !== "far" ? 0.01 : motion.startsWith("bat") ? 0.05 : 0.2;

describe.each(["near", "mid", "far"] as const)("clothes at the %s level", (level) => {
  it.each(Object.entries(BUILDS))("keep the neckband on top of the shirt, %s", (_, build) => {
    for (const [motion, t] of POSES)
      // Folds in front of the shoulder may still lean over a little of it.
      expect(bandUnderShirt(level, build, bonesIn(motion, t, "R")), `${motion} ${t}`).toBeLessThan(
        motion === "stand" ? 0.02 : 0.09,
      );
  });

  it.each(Object.entries(BUILDS))("keep the arm inside the sleeve, %s", (_, build) => {
    for (const [motion, t] of POSES)
      for (const side of ["L", "R"] as const)
        expect(armThroughSleeve(level, build, bonesIn(motion, t, side)), `${motion} ${t} ${side}`).toBeLessThan(mostOut(level, motion)); // prettier-ignore
  });
});

it("keeps the shirt's opening at the neck of a strong player", () => {
  // The back of the band went 3 cm out and up with a shirt that grew, and the neck stayed.
  const band = partOf("near", "collar");
  const { position } = applyShapes(band, { power: 0.97 });
  const plain = applyShapes(band, { power: 0.01 }).position;
  const moved = Array.from({ length: band.count }, (_, i) =>
    Math.hypot(...[0, 1, 2].map((k) => position[i * 3 + k] - plain[i * 3 + k])),
  );
  expect(Math.max(...moved)).toBeLessThan(0.02);
});

it("leaves out only skin that is under the shirt", () => {
  const head = assets.faces.get("male-adult-01")!.heads.get("near")!;
  const band = partOf("near", "collar");
  const cut = withoutShoulders(head, band);
  expect(cut.index.length).toBeLessThan(head.index.length);
  expect(withoutShoulders(head, band)).toBe(cut);
  const kept = new Set(cut.index);
  const highest = Math.max(...Array.from({ length: band.count }, (_, i) => band.position[i * 3 + 1])); // prettier-ignore
  for (const i of head.index)
    if (!kept.has(i)) expect(head.position[i * 3 + 1]).toBeLessThan(highest);
  expect(withoutShoulders(head, undefined)).toBe(head);
});

it("has nothing to sew without a shirt", () => {
  const parts = new Map([["collar", partOf("far", "collar")]]);
  expect(sewTogether(parts)).toBe(parts);
});
