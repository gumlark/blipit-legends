import { FACE_SIZES, HAIR_STYLES } from "@blipit/league";
import { readFileSync } from "node:fs";
import { type Mesh, Ray, Texture, TextureLoader, Vector3 } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { crossing } from "./accessoryFit.testHelper";
import { assemble } from "./assemble";
import {
  type CharacterAssets,
  disposeAssets,
  type Level,
  loadCharacterAssets,
  type PartGeometry,
  readPart,
} from "./assets";
import { atOnce } from "./features/growing";
import { growHair } from "./features/hair";
import { reshapeHead } from "./features/reshape";
import { Shirt } from "./features/shirt";
import { withoutHair } from "./features/skull";
import { unsettleHead } from "./head";
import people from "./people.json";
import { RIG_BONES } from "./rig";
import { applyShapes } from "./shape";
import { HAT_GAP, HatLining, remembered, SKULL, tuckUnder } from "./tuck";

const bytes = (url: string) => new Uint8Array(readFileSync("public" + url)).buffer;
let assets: CharacterAssets;
const levels: Level[] = ["near", "mid", "far"];
const styles = [
  "sunglasses-wrap",
  "sunglasses-flat",
  "glasses-clear",
  "bandana",
  "headband-narrow",
  "headband-wide",
];
const load = async (name: string, level: Level) => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const data = bytes(`/broadcast/characters/${name}-${level}.glb`);
  const gltf = await loader.parseAsync(data, "");
  const meshes = gltf.scene.children as Mesh[];
  const parts = meshes.map(readPart);
  const slots = meshes.map((m) => m.name);
  const lens = meshes[1]?.material;
  const opacity = Array.isArray(lens) ? undefined : lens?.opacity;
  meshes.forEach((m) => m.geometry.dispose());
  return { parts, slots, opacity, size: data.byteLength };
};

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => ({
    ok: true,
    arrayBuffer: async () => bytes(url),
  }));
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  assets = await loadCharacterAssets({ quality: "high", baseUrl: "/" });
  expect([...assets.faces.keys()].sort()).toEqual(people.map((p) => p.face).sort());
});
afterAll(() => {
  disposeAssets(assets);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const fitted = (p: PartGeometry, target: string): PartGeometry => ({
  ...p,
  ...applyShapes(p, { [target]: 1 }),
});
const liningOf = (parts: PartGeometry[]) => {
  const position = new Float32Array(parts.reduce((n, p) => n + p.position.length, 0));
  const indices: number[] = [];
  let start = 0;
  for (const part of parts) {
    position.set(part.position, 3 * start);
    for (const i of part.index) indices.push(start + i);
    start += part.count;
  }
  return new HatLining(position, new Uint16Array(indices));
};

const outside = (points: Float32Array, lining: HatLining, lowest = 0) => {
  let worst = 0;
  for (let i = 0; i < points.length; i += 3) {
    if (points[i + 1] < lowest) continue;
    const x = points[i],
      y = points[i + 1] - SKULL[1],
      z = points[i + 2] - SKULL[2];
    worst = Math.max(worst, Math.hypot(x, y, z) - lining.reach(x, y, z));
  }
  return worst;
};

function sight(head: PartGeometry, part: PartGeometry, side: number) {
  const eye = new Vector3();
  let count = 0;
  for (let i = 0; i < head.count; i++) {
    const u = head.uv[2 * i],
      v = head.uv[2 * i + 1];
    if (
      head.position[i * 3] * side > 0 &&
      u > 0.196 &&
      u < 0.35 &&
      v < 0.155 &&
      head.position[i * 3 + 1] > 1.68
    ) {
      eye.add(new Vector3().fromArray(head.position, i * 3));
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
  eye.divideScalar(count);
  const ray = new Ray(eye, new Vector3(0, 0, 1));
  const point = (k: number) => new Vector3().fromArray(part.position, 3 * part.index[k]);
  for (let i = 0; i < part.index.length; i += 3) {
    if (ray.intersectTriangle(point(i), point(i + 1), point(i + 2), false, new Vector3()))
      return true;
  }
  return false;
}

describe.each(levels)("player accessories at %s", (level) => {
  it.each(styles)("%s has the expected slots, head binding and mobile budget", async (style) => {
    const { slots, parts, size, opacity } = await load(style, level);
    const glasses = style.includes("glasses");
    expect(slots).toEqual(
      glasses
        ? ["glasses_frame", "glasses_lens"]
        : style === "bandana"
          ? ["bandana", "bandana_tie"]
          : ["headband"],
    );
    if (glasses) expect(opacity).toBeCloseTo(style === "glasses-clear" ? 0.12 : 1);
    expect(parts.reduce((n, p) => n + p.index.length / 3, 0)).toBeLessThanOrEqual(
      { near: 3460, mid: 1380, far: 498 }[level],
    );
    expect(size).toBeLessThanOrEqual({ near: 35800, mid: 18960, far: 10172 }[level]);
    for (const part of parts) {
      expect(
        part.skinIndex.every((bone, i) => i % 4 !== 0 || bone === RIG_BONES.indexOf("head")),
      ).toBe(true);
      expect(part.skinWeight.every((w, i) => w === Number(i % 4 === 0))).toBe(true);
      expect(part.normal.every(Number.isFinite)).toBe(true);
    }
  });

  it.each(styles)("%s clears the cap and both ear flap sides", async (style) => {
    const { parts } = await load(style, level);
    const kit = assets.levels.get(level)!;
    const cap = kit.get("cap")!,
      helmet = kit.get("helmet")!;
    for (const p of parts) {
      expect(crossing(fitted(p, "under_cap"), cap)).toBeNull();
      const under = fitted(p, "under_helmet");
      expect(crossing(under, helmet)).toBeNull();
      expect(
        crossing(under, { ...helmet, position: helmet.position.map((v, i) => (i % 3 ? v : -v)) }),
      ).toBeNull();
    }
    if (style.includes("glasses")) {
      // Moving it a few millimetres down must touch the bill.
      const perched = parts.map((p) => fitted(p, "on_brim"));
      for (const p of perched) expect(crossing(p, cap)).toBeNull();
      expect(
        perched.some((p) =>
          crossing(
            { ...p, position: p.position.map((v, i) => (i % 3 === 1 ? v - 0.004 : v)) },
            cap,
          ),
        ),
      ).toBe(true);
    }
  });

  it.each(styles)("%s fits every head and leaves the eyes unobstructed", async (style) => {
    const { parts } = await load(style, level);
    const lining = liningOf(parts);
    for (const [name, face] of assets.faces) {
      for (const head of [
        face.heads.get(level)!,
        face.cropped?.get(level),
        ...[-1, 1].map((s) =>
          reshapeHead(face.heads, level, Object.fromEntries(FACE_SIZES.map((k) => [k, s])), s),
        ),
      ]) {
        if (!head) continue;
        const v = tuckUnder(head.position, lining, HAT_GAP[level]);
        expect(outside(v, lining), name).toBe(0);
      }
      for (const side of [-1, 1]) {
        const near = face.heads.get("near")!;
        expect(sight(near, parts[0], side), name).toBe(false);
        if (style.includes("glasses")) expect(sight(near, parts[1], side), name).toBe(true);
      }
    }
  });
  it("keeps the rims and arms clear of each fabric band", async () => {
    const sets = await Promise.all(styles.map((style) => load(style, level)));
    for (const target of ["bare", "under_cap", "under_helmet"]) {
      for (const { parts: glasses } of sets.slice(0, 3)) {
        for (const { parts: cloth } of sets.slice(3)) {
          for (const p of glasses) {
            expect(crossing(fitted(p, target), fitted(cloth[0], target)), target).toBeNull();
          }
        }
      }
    }
  });

  it("fits generated hair and beards on all faces", async () => {
    const outfit = { paints: {} } as never;
    const jersey = assemble(
      assets.levels.get("near")!,
      [{ part: "jersey" }, { part: "collar" }],
      outfit,
      {},
      true,
    );
    const shirt = new Shirt(jersey);
    const kit = assets.levels.get(level)!;
    const lenses = await load("sunglasses-wrap", level);
    const band = await load("bandana", level);
    const beards = ["full", "long", "goatee", "short", "chinstrap", "mustache"] as const;
    for (const h of ["helmet", "cap"]) {
      const worn = [...lenses.parts, ...band.parts].map((p) => fitted(p, "under_" + h));
      const lining = liningOf([...worn, kit.get(h)!]);
      const guard = liningOf(worn);
      const tie = worn[worn.length - 1];
      let tailDepth = -Infinity;
      if (h === "helmet") {
        const z = Array.from(tie.position).filter(
          (_, i) => i % 3 === 2 && tie.position[i - 1] < 1.64,
        );
        tailDepth = Math.max(...z);
        expect(tailDepth).toBeLessThan(-0.03);
      }
      const hat = { lining, gap: HAT_GAP[level], helmet: false };
      const comb = { lining: remembered(lining), gap: hat.gap, open: h === "cap" };
      for (const [j, [name, face]] of [...assets.faces].entries()) {
        const head = withoutHair((face.cropped ?? face.heads).get(level)!);
        const skin = assemble(
          new Map([["head", head]]),
          [{ part: "head" }],
          outfit,
          {},
          false,
          hat,
        );
        // Cover every head in both hats, rotating through the style pairs.
        const i = (j + Number(h === "cap") * 3) % HAIR_STYLES.length;
        const hair = HAIR_STYLES[i];
        const grown = atOnce(
          growHair({
            skin,
            features: { hair, hairLength: 1, beard: beards[i] },
            hairColor: 0x332211,
            level,
            quality: "high",
            hat: comb,
            shirt,
          }),
        );
        for (const piece of [grown.hair, grown.beard]) {
          if (!piece) continue;
          const points = unsettleHead(piece.geometry.attributes.position.array as Float32Array);
          // Paths are tucked before growing. Check their actual ribbon edges once spread.
          const fitted = tuckUnder(points, guard, 0.003);
          // Hair below the skull can hang past a tie. Here the clearance is in
          // depth at the nape instead of along a ray through the player's shoulder.
          if (h === "helmet") {
            let nearest = Infinity;
            for (let k = 0; k < fitted.length; k += 3) {
              if (fitted[k + 1] < 1.64 && fitted[k + 1] > 1.58 && Math.abs(fitted[k]) < 0.056) {
                fitted[k + 2] = Math.max(fitted[k + 2], -0.03);
                nearest = Math.min(nearest, fitted[k + 2]);
              }
            }
            expect(nearest).toBeGreaterThan(tailDepth);
          }
          expect(
            outside(fitted, guard, 1.64),
            [name, h, hair, piece === grown.hair ? "hair" : "beard"].join(" "),
          ).toBe(0);
          piece.geometry.dispose();
        }
        skin.dispose();
      }
    }
    jersey.dispose();
  });
});
