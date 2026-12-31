import { FACE_SIZES, HAIR_STYLES } from "@blipit/league";
import { readFileSync } from "node:fs";
import { type Mesh, Ray, Texture, TextureLoader, Vector3 } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { clearNape, contactLining, crossing, pressContacts } from "./accessoryFit.testHelper";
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
import { RIG_BONES, ZONES } from "./rig";
import { applyShapes } from "./shape";
import { HAT_GAP, HatLining, remembered, SKULL, tuckUnder } from "./tuck";

const bytes = (url: string) => new Uint8Array(readFileSync("public" + url)).buffer;
let assets: CharacterAssets;
const levels: Level[] = ["near", "mid", "far"];
const styles = ["sunglasses-wrap", "sunglasses-flat", "glasses-clear", "bandana", "headband-wide"];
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

  it.each(styles)(
    "%s clears the cap, both ear flap sides and both catchers with cages",
    async (style) => {
      const { parts } = await load(style, level);
      const kit = assets.levels.get(level)!;
      const cap = kit.get("cap")!,
        helmet = kit.get("helmet")!;
      for (const p of parts) {
        expect(crossing(fitted(p, "under_cap"), cap)).toBeNull();
        if (style.includes("glasses")) expect(crossing(fitted(p, "wide"), cap)).toBeNull();
        const under = fitted(p, "under_helmet");
        for (const n of ["catcher_helmet", "mask", "hockey_shell", "hockey_cage"]) {
          expect(crossing(under, kit.get(n)!), n).toBeNull();
        }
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
    },
  );

  it.each(styles)("%s fits every head and leaves the eyes unobstructed", async (style) => {
    const { parts } = await load(style, level);
    const lining = liningOf(parts);
    const contacts = contactLining(lining, !style.includes("glasses"));
    for (const [name, face] of assets.faces) {
      for (const head of [
        face.heads.get(level)!,
        face.cropped?.get(level),
        ...[-1, 1].map((s) =>
          reshapeHead(face.heads, level, Object.fromEntries(FACE_SIZES.map((k) => [k, s])), s),
        ),
      ]) {
        if (!head) continue;
        const v = pressContacts(head.position, contacts, 0.0015);
        expect(outside(v, lining, 1.64), name).toBe(0);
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
            const fabric = fitted(cloth[0], target);
            expect(crossing(fitted(p, target), fabric), target).toBeNull();
            if (target !== "under_helmet")
              expect(crossing(fitted(p, "wide"), fabric), target).toBeNull();
          }
        }
      }
    }
  });

  it("covers the crown up to the pole and turns the sweatband back into the forehead", async () => {
    const {
      parts: [cloth],
    } = await load("bandana", level);
    for (const target of ["bare", "under_cap", "under_helmet"]) {
      const cap = liningOf([fitted(cloth, target)]);
      for (const height of [0.1, 0.6, 1, 4]) {
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12;
          expect(cap.reach(Math.cos(a), height, Math.sin(a))).toBeLessThan(0.13);
        }
      }
      expect(cap.reach(0, 1, 0)).toBeGreaterThan(0.045);
    }
    const {
      parts: [band],
    } = await load("headband-wide", level);
    const front = forward(band, 0, 1.755),
      upper = forward(band, 0, 1.786);
    expect(front - upper).toBeGreaterThan(0.01);
    expect(front - upper).toBeLessThan(0.018);
    // At the lower rear edge a close crop exposes any extra stand-off.
    const back = liningOf([band]).reach(0, 1.72 - SKULL[1], -0.09);
    expect(back).toBeGreaterThan(0.093);
    expect(back).toBeLessThan(0.104);
  });

  it.each(["helmet", "cap", "catcher_helmet", "hockey_shell"])(
    "fits hair and beards under %s",
    async (h) => {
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
      const sets = await Promise.all(styles.map((style) => load(style, level)));
      const beards = ["full", "long", "goatee", "short", "chinstrap", "mustache"] as const;
      const rigid = h !== "cap";
      const kitParts = [kit.get(h)!];
      if (h === "catcher_helmet") kitParts.push(kit.get("mask")!);
      if (h === "hockey_shell") kitParts.push(kit.get("hockey_cage")!);
      const edges = ["construction-male-08", "sports-male-03", "male-adult-10"];
      for (const [j, [name, face]] of [...assets.faces].entries()) {
        const edge = edges.includes(name);
        if (!edge && kitParts.length === 2) continue;
        const head = withoutHair((face.cropped ?? face.heads).get(level)!);
        // Rotate through the styles on every face. On the width extremes
        // check all three frames with short and long hair in every kit.
        const i = (j + Number(h === "cap") * 3) % HAIR_STYLES.length;
        for (const pair of edge ? [0, 1, 2] : [j % 3]) {
          const broad = name === "male-adult-10" || name === "sports-male-03";
          const arms = rigid ? "under_helmet" : broad ? "wide" : "bare";
          const glasses = sets[pair].parts.map((p) => fitted(p, arms));
          const cloth = sets[3 + (pair % 2)].parts.map((p) =>
            fitted(p, rigid ? "under_helmet" : "under_cap"),
          );
          const worn = [...glasses, ...cloth];
          const lining = liningOf([...worn, ...kitParts]);
          const guard = liningOf(worn);
          const tie = cloth[1];
          let tailDepth = -Infinity;
          if (rigid && tie) {
            // Below the neck the tails and hair both angle back. Compare them
            // in a plane with the same slope to detect crossing along their length.
            for (let k = 0; k < tie.position.length; k += 3) {
              const y = tie.position[k + 1];
              if (y < 1.64)
                tailDepth = Math.max(tailDepth, tie.position[k + 2] + 0.63 * (1.65 - y));
            }
            expect(Number.isFinite(tailDepth)).toBe(true);
            expect(tailDepth).toBeLessThan(-0.01);
          }
          const hat = { lining, gap: HAT_GAP[level], helmet: false };
          const comb = { lining: remembered(lining), gap: hat.gap };
          const skin = assemble(
            new Map([["head", head]]),
            [{ part: "head" }],
            outfit,
            {},
            false,
            hat,
          );
          for (const hair of edge ? (["buzz", "straight"] as const) : [HAIR_STYLES[i]]) {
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
              const tucked = tuckUnder(points, guard, 0.003);
              // Hair below the skull can hang past a tie. Here the clearance is in
              // depth at the nape instead of along a ray through the player's shoulder.
              if (rigid && tie) {
                clearNape(tucked);
                let nearest = Infinity;
                for (let k = 0; k < tucked.length; k += 3) {
                  if (tucked[k + 1] < 1.64 && tucked[k + 1] > 1.58 && Math.abs(tucked[k]) < 0.056) {
                    nearest = Math.min(nearest, tucked[k + 2] + 0.63 * (1.65 - tucked[k + 1]));
                  }
                }
                expect(nearest).toBeGreaterThan(tailDepth);
              }
              expect(
                outside(tucked, guard, 1.64),
                [name, h, hair, piece === grown.hair ? "hair" : "beard"].join(" "),
              ).toBe(0);
              piece.geometry.dispose();
            }
          }
          skin.dispose();
        }
      }
      jersey.dispose();
    },
    90000,
  );
});
/** Sample at lid height, not through the centre of the eyeball behind the lid. */
function forward(part: PartGeometry, x: number, y: number) {
  const ray = new Ray(new Vector3(x, y, 0.26), new Vector3(0, 0, -1));
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    hit = new Vector3();
  let front = -Infinity;
  for (let i = 0; i < part.index.length; i += 3) {
    a.fromArray(part.position, 3 * part.index[i]);
    b.fromArray(part.position, 3 * part.index[i + 1]);
    c.fromArray(part.position, 3 * part.index[i + 2]);
    if (ray.intersectTriangle(a, b, c, false, hit)) front = Math.max(front, hit.z);
  }
  return front;
}

it.each(styles.slice(0, 3))(
  "%s follows the cheeks and sits 12 to 14 mm ahead of the lids",
  async (style) => {
    const {
      parts: [frame, lens],
    } = await load(style, "near");
    for (const side of [-1, 1]) {
      const at = (x: number) => forward(lens, side * x, 1.719);
      const centre = at(0.033);
      const outer = at(0.055);
      // The innermost pad point must reach the bare nose before compression.
      let pad = new Vector3(0, 0, Infinity);
      for (let i = 0; i < frame.count; i++) {
        const point = new Vector3().fromArray(frame.position, i * 3);
        if (ZONES[frame.zone[i]] === "pad" && point.x * side > 0 && point.z < pad.z) pad = point;
      }
      expect(pad.z).toBeGreaterThan(0.15);
      expect(centre - outer).toBeGreaterThan(0.009);
      expect(centre - at(0.061)).toBeGreaterThan(0.016);
      for (const [name, face] of assets.faces) {
        const head = face.heads.get("near")!;
        expect(pad.z, name).toBeLessThanOrEqual(forward(head, pad.x, pad.y));
        const gap = centre - forward(head, side * 0.033, 1.719);
        expect(gap, name).toBeGreaterThanOrEqual(0.0119);
        expect(gap, name).toBeLessThanOrEqual(0.0141);
      }
      // Measure the inner side of the arm above the ear, away from hinge pins.
      const temple = (p: PartGeometry) => {
        let inner = Infinity;
        for (let i = 0; i < p.count; i++) {
          const [x, y, z] = p.position.subarray(3 * i, 3 * i + 3);
          if (x * side > 0 && z > 0.065 && z < 0.086 && y > 1.72) inner = Math.min(inner, x * side);
        }
        return inner;
      };
      expect(temple(frame)).toBeGreaterThan(0.074);
      expect(temple(frame)).toBeLessThan(0.079);
      expect(temple(fitted(frame, "wide")) - temple(frame)).toBeCloseTo(0.006, 3);
    }
  },
);

it.each(["sunglasses-flat", "glasses-clear"])(
  "%s covers the eye socket with a broad plastic rim and temples",
  async (style) => {
    const {
      parts: [frame, lens],
    } = await load(style, "near");
    const height = (
      part: PartGeometry,
      select: (x: number, z: number, index: number) => boolean,
    ) => {
      const ys = [];
      for (let i = 0; i < part.count; i++) {
        const [x, y, z] = part.position.subarray(3 * i, 3 * i + 3);
        if (select(Math.abs(x), z, i)) ys.push(y);
      }
      return [Math.min(...ys), Math.max(...ys)];
    };
    const [low, high] = height(lens, () => true);
    expect(high - low).toBeGreaterThan(0.039);
    const [bottom, top] = height(frame, (x, z) => x > 0.02 && x < 0.05 && z > 0.145);
    expect(top - high).toBeGreaterThan(0.004);
    expect(low - bottom).toBeGreaterThan(0.003);
    const [armLow, armHigh] = height(frame, (x, z) => x > 0.066 && z > 0.094 && z < 0.114);
    expect(armHigh - armLow).toBeGreaterThan(0.012);
    if (style === "sunglasses-flat") {
      const [, centre] = height(frame, (x, z) => x < 0.004 && z > 0.16);
      expect(centre).toBeCloseTo(top, 3);
    } else {
      const [pad] = height(
        frame,
        (x, z, i) => x < 0.003 && z < 0.172 && ZONES[frame.zone[i]] === "pad",
      );
      expect(pad).toBeLessThan(1.728);
    }
  },
);
