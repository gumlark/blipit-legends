import { FACE_SIZES, HAIR_STYLES } from "@blipit/league";
import { readFileSync } from "node:fs";
import { type Mesh, Ray, Texture, TextureLoader, Vector3 } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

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
import { classicSize, hockeyCrown, hockeySize } from "./maskMeasurements.testHelper";
import people from "./people.json";
import { RIG_BONES, ZONES } from "./rig";
import { HAT_GAP, HatLining, remembered, SKULL, tuckUnder } from "./tuck";

const bytes = (url: string) => new Uint8Array(readFileSync("public" + url)).buffer;
let assets: CharacterAssets;

const levels: Level[] = ["near", "mid", "far"];
beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => ({
    ok: true,
    arrayBuffer: async () => bytes(url),
  }));
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  assets = await loadCharacterAssets({ quality: "high", baseUrl: "/" });
});
afterAll(() => {
  disposeAssets(assets);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(["hockey", "classic"])("%s catcher kit", (style) => {
  const steelZone = style === "hockey" ? "metal" : "cage";
  const kit = new Map<Level, Map<string, PartGeometry>>();
  beforeAll(async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    for (const level of levels) {
      const gltf = await loader.parseAsync(
        bytes(`/broadcast/characters/${style}-${level}.glb`),
        "",
      );
      const parts = new Map<string, PartGeometry>();
      for (const child of gltf.scene.children) {
        const mesh = child as Mesh;
        parts.set(mesh.name, readPart(mesh));
        mesh.geometry.dispose();
      }
      kit.set(level, parts);
    }
  });
  it.each(levels)(
    "keeps both head slots, team paint and the combined triangle budget at %s",
    (level) => {
      const parts = kit.get(level)!;
      expect([...parts.keys()]).toEqual(["catcher_helmet", "mask"]);
      let count = 0;
      for (const p of parts.values()) {
        count += p.index.length / 3;

        expect(
          p.skinIndex.every((bone, i) => i % 4 !== 0 || bone === RIG_BONES.indexOf("head")),
        ).toBe(true);
        expect(p.skinWeight.every((w, i) => w === Number(i % 4 === 0))).toBe(true);
        expect(p.normal.every(Number.isFinite)).toBe(true);
      }
      expect(count).toBeLessThanOrEqual(
        { near: style === "hockey" ? 3500 : 3000, mid: 1400, far: 500 }[level],
      );
      const zones = new Set(
        [...parts.values()].flatMap((p) => Array.from(p.zone, (i) => ZONES[i])),
      );
      for (const z of ["helmet", "pad", "lining", "strap"]) expect(zones.has(z)).toBe(true);
      expect(parts.get("mask")!.zone.some((z) => ZONES[z] === steelZone)).toBe(true);
    },
  );

  it.each(levels)("matches the measured dimensions and strap fit at %s", (level) => {
    const parts = kit.get(level)!;
    const measure = style === "hockey" ? hockeySize : classicSize;
    measure(parts.get("catcher_helmet")!, parts.get("mask")!);
  });

  if (style === "hockey") {
    it.each(levels)("has a smooth crown without lateral steps at %s", (level) => {
      hockeyCrown(kit.get(level)!.get("catcher_helmet")!);
    });
  }

  // Look through the photographed eyeball UV islands used in skinMaterial.
  // Use the near face as the anatomical reference even when the LOD omits eyes.
  function eyes(head: PartGeometry) {
    return [-1, 1].map((side) => {
      const centre = new Vector3();
      let n = 0;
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
          centre.add(new Vector3().fromArray(head.position, i * 3));
          n++;
        }
      }
      expect(n).toBeGreaterThan(0);
      return centre.divideScalar(n);
    });
  }

  function clear(eye: Vector3, part: PartGeometry) {
    const ray = new Ray(eye, new Vector3(0, 0, 1));
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3(),
      hit = new Vector3();
    for (let i = 0; i < part.index.length; i += 3) {
      a.fromArray(part.position, 3 * part.index[i]);
      b.fromArray(part.position, 3 * part.index[i + 1]);
      c.fromArray(part.position, 3 * part.index[i + 2]);
      if (ray.intersectTriangle(a, b, c, false, hit)) return false;
    }
    return true;
  }

  const inside = (v: Float32Array, lining: HatLining) => {
    let worst = 0;
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i],
        y = v[i + 1] - SKULL[1],
        z = v[i + 2] - SKULL[2];
      worst = Math.max(worst, Math.hypot(x, y, z) - lining.reach(x, y, z));
    }
    return worst;
  };

  it.each(levels)("clears every head, ears and both sight lines at %s", (level) => {
    const parts = kit.get(level)!;
    const shell = parts.get("catcher_helmet")!,
      cage = parts.get("mask")!;
    const lining = new HatLining(shell.position, shell.index);
    const bars = new HatLining(cage.position, cage.index);
    expect([...assets.faces.keys()].sort()).toEqual(people.map((p) => p.face).sort());
    for (const [name, face] of assets.faces) {
      for (const head of [
        face.heads.get(level)!,
        face.cropped?.get(level),
        ...[-1, 1].map((size) =>
          reshapeHead(
            face.heads,
            level,
            Object.fromEntries(FACE_SIZES.map((k) => [k, size])),
            size,
          ),
        ),
      ]) {
        if (!head) continue;
        const v = tuckUnder(head.position, lining, HAT_GAP[level]);
        expect(inside(v, lining), name).toBe(0);
        expect(inside(v, bars), name).toBe(0);
      }
      for (const eye of eyes(face.heads.get("near")!)) {
        for (const dx of [-0.006, 0, 0.006]) {
          const point = eye.clone().add(new Vector3(dx, 0, 0));
          expect(clear(point, shell) && clear(point, cage), name).toBe(true);
        }
      }
    }
  });

  it.each(levels)("leaves room for generated hair at %s", (level) => {
    const shell = kit.get(level)!.get("catcher_helmet")!;
    const lining = new HatLining(shell.position, shell.index);
    // The foam can compress. Hair must stay behind the hard shell and steel.
    const exterior = new HatLining(
      shell.position,
      shell.index.filter((i) => !["lining", "pad"].includes(ZONES[shell.zone[i]])),
    );
    const cage = kit.get(level)!.get("mask")!;
    const steel = new HatLining(cage.position, cage.index);
    const hat = { lining, gap: HAT_GAP[level], helmet: false };
    const outfit = { paints: {} } as never;
    const shirt = new Shirt(
      assemble(
        assets.levels.get("near")!,
        [{ part: "jersey" }, { part: "collar" }],
        outfit,
        {},
        true,
      ),
    );
    for (const [name, face] of assets.faces) {
      const head = withoutHair((face.cropped ?? face.heads).get(level)!);
      const skin = assemble(new Map([["head", head]]), [{ part: "head" }], outfit, {}, false, hat);
      for (const hair of HAIR_STYLES) {
        const grown = atOnce(
          growHair({
            skin,
            features: { hair, hairLength: 1 },
            hairColor: 0x332211,
            level,
            quality: "high",
            hat: { lining: remembered(lining), gap: hat.gap, open: false },
            shirt,
          }),
        );
        const geometry = grown.hair?.geometry;
        if (!geometry) continue;
        const v = unsettleHead(geometry.attributes.position.array as Float32Array);
        const amount = Math.max(inside(v, exterior), inside(v, steel));
        expect(amount, `${name} ${hair}`).toBe(0);
        geometry.dispose();
      }
      skin.dispose();
    }
  });
  // A wire must have a closed cross-section and capped ends, even at distance.
  it.each(levels)("uses closed steel tubes at %s", (level) => {
    const { index: all, position, zone } = kit.get(level)!.get("mask")!;
    const index = all.filter((i) => ZONES[zone[i]] === steelZone);
    const edges = new Set<number>();
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    let volume = 0;
    for (let i = 0; i < index.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const from = index[i + j],
          to = index[i + ((j + 1) % 3)];
        if (!edges.delete(to * 65536 + from)) edges.add(from * 65536 + to);
      }
      a.fromArray(position, 3 * index[i]);
      b.fromArray(position, 3 * index[i + 1]);
      c.fromArray(position, 3 * index[i + 2]);
      volume += a.dot(b.cross(c)) / 6;
    }
    expect(edges.size).toBe(0);
    expect(volume).toBeGreaterThan(0.00001);
  });

  it.each(levels)("has no coincident triangles across the double-sided kit at %s", (level) => {
    const seen = new Set<string>();
    let duplicates = 0;
    for (const part of kit.get(level)!.values()) {
      const corners = Array.from({ length: part.count }, (_, i) =>
        part.position.subarray(i * 3, i * 3 + 3).join(","),
      );
      for (let i = 0; i < part.index.length; i += 3) {
        // Compare decoded positions across both slots, regardless of winding or UV seams.
        const key = Array.from(part.index.subarray(i, i + 3), (j) => corners[j])
          .sort()
          .join("/");
        if (seen.has(key)) duplicates++;
        seen.add(key);
      }
    }
    expect(duplicates).toBe(0);
  });

  it.each(levels)("unwraps every shell triangle inside the glossy helmet swatch at %s", (level) => {
    const { index, uv, zone } = kit.get(level)!.get("catcher_helmet")!;
    for (let i = 0; i < index.length; i += 3) {
      if (ZONES[zone[index[i]]] !== "helmet") continue;
      const [a, b, c] = Array.from(index.subarray(i, i + 3), (j) => [
        uv[2 * j] * 2048,
        uv[2 * j + 1] * 2048,
      ]);
      for (const [u, v] of [a, b, c]) {
        expect(Math.abs(u - 1034)).toBeLessThan(41);
        expect(Math.abs(v - 1725)).toBeLessThan(41);
      }
      expect(
        Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])),
      ).toBeGreaterThan(0);
    }
  });
});
