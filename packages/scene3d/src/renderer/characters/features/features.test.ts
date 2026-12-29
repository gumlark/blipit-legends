import {
  BEARD_STYLES,
  drawKit,
  HAIR_STYLES,
  type PlayerFeatures,
  USUAL_HAIR_LENGTH,
} from "@blipit/league";
import { readFileSync } from "node:fs";
import path from "node:path";
import { type BufferGeometry, type SkinnedMesh, Texture, TextureLoader } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { loadCharacterLibrary } from "..";
import { assemble, liningOf, SHEETS } from "../assemble";
import {
  type CharacterAssets,
  type Level,
  loadCharacterAssets,
  type PartGeometry,
} from "../assets";
import { createIdentity } from "../identity";
import { HAT_GAP, SKULL } from "../tuck";
import { needsPaint, paintFace, type Pixels, rgbOf, smoothNormals } from "./facePaint";
import { growHair, type HairJob } from "./hair";
import { PaintedFaces } from "./paintedFaces";
import { reshapeHead } from "./reshape";
import { skullRadius, withoutHair } from "./skull";
import { strandsOf } from "./strands";

const FOLDER = path.resolve("public/broadcast/characters");
const LEVELS: readonly Level[] = ["near", "mid", "far"];
const LONG_HAIRED = "male-adult-01";
let assets: CharacterAssets;
let heads: ReadonlyMap<Level, PartGeometry>;

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(FOLDER, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  assets = await loadCharacterAssets({ quality: "high", baseUrl: "/", faces: [LONG_HAIRED] });
  heads = assets.faces.get(LONG_HAIRED)!.heads;
});
afterAll(() => vi.unstubAllGlobals());

const worn = (features: PlayerFeatures, level: Level = "near"): HairJob => {
  const parts = new Map([...assets.levels.get(level)!, ["head", heads.get(level)!]]);
  const lining = liningOf(parts, [{ part: "cap" }], {})!;
  const hat = { lining, gap: HAT_GAP[level], helmet: false };
  const skin = assemble(parts, [{ part: "head" }], { paints: {} } as never, {}, false, hat);
  return { skin, features, hairColor: 0x332211, level, hat };
};
const lowest = (hair: BufferGeometry): number => {
  hair.computeBoundingBox();
  return hair.boundingBox!.min.y;
};

describe("sizes of a face", () => {
  it("leaves the head of whoever chose none exactly as it is", () => {
    for (const level of LEVELS) {
      expect(reshapeHead(heads, level, undefined)).toBe(heads.get(level));
      expect(reshapeHead(heads, level, { beard: "full" })).toBe(heads.get(level));
    }
  });

  it.each([
    "eyeSize",
    "eyeSpacing",
    "noseWidth",
    "noseLength",
    "mouthWidth",
    "lips",
    "jaw",
  ] as const)("moves the skin a little for %s, and stays a face", (name) => {
    const before = heads.get("near")!;
    for (const size of [-1, 1]) {
      const { position } = reshapeHead(heads, "near", { [name]: size });
      let furthest = 0;
      for (let i = 0; i < position.length; i++) {
        expect(Number.isFinite(position[i])).toBe(true);
        furthest = Math.max(furthest, Math.abs(position[i] - before.position[i]));
      }
      expect(furthest).toBeGreaterThan(0.001);
      expect(furthest).toBeLessThan(0.015);
    }
  });
});

describe("hair", () => {
  it("presses long hair of the photograph down to the skull", () => {
    const head = heads.get("near")!;
    const furthestBack = ({ position, index }: PartGeometry) =>
      Math.min(...Array.from(index, (i) => (position[i * 3 + 1] > 1.66 ? position[i * 3 + 2] : 0)));
    const shaved = withoutHair(head);
    expect(furthestBack(shaved)).toBeGreaterThan(furthestBack(head) + 0.01);
    expect(SKULL[2] - skullRadius(180, 0)).toBeLessThan(furthestBack(shaved) + 0.01);
  });

  it("grows for every style at every distance, with fewer corners further away", () => {
    const grown = [
      ...HAIR_STYLES.filter((hair) => hair !== "shaved").map((hair) => ({ hair, hairLength: 1 })),
      ...BEARD_STYLES.filter((beard) => beard !== "shaved" && beard !== "stubble").map((beard) => ({
        beard,
      })),
    ];
    for (const features of grown) {
      const counts = LEVELS.map((level) => {
        const hair = growHair(worn(features, level))!;
        expect(hair.attributes.position.array.every(Number.isFinite)).toBe(true);
        return hair.index!.count / 3;
      });
      expect(counts[1], JSON.stringify(features)).toBeLessThan(counts[0]);
      expect(counts[2], JSON.stringify(features)).toBeLessThan(counts[1]);
      expect(counts[0]).toBeLessThan(14_000);
      expect(counts[2]).toBeLessThan(700);
    }
  });

  it("needs nothing extra for what is shaved or only painted", () => {
    for (const features of [
      {},
      { hair: "shaved" },
      { beard: "shaved" },
      { beard: "stubble" },
      { jaw: 1 },
    ] as const)
      expect(growHair(worn(features))).toBeNull();
  });

  it("hangs lower the longer it is, and stays under the cap", () => {
    for (const hair of ["straight", "curly", "dreadlocks", "ponytail"] as const) {
      const [short, long] = [0.2, 1].map((hairLength) => growHair(worn({ hair, hairLength }))!);
      expect(lowest(long)).toBeLessThan(lowest(short) - 0.05);
      expect(lowest(long)).toBeGreaterThan(1.42);
      long.computeBoundingBox();
      expect(long.boundingBox!.max.y).toBeLessThan(1.87);
    }
  });

  it("draws every style without a length as long as the editor says it is", () => {
    for (const hair of HAIR_STYLES) {
      const [unsaid, said] = [undefined, USUAL_HAIR_LENGTH].map((hairLength) =>
        growHair(worn({ hair, hairLength })),
      );
      expect(unsaid?.attributes.position.array, hair).toEqual(said?.attributes.position.array);
    }
  });

  it("draws the same hairs every time, without a download", () => {
    const tile = strandsOf("curly");
    expect(tile.some((height) => height > 0.9)).toBe(true);
    expect(tile.every((height) => height >= 0 && height <= 1)).toBe(true);
    expect(strandsOf("curly")).toBe(tile);
  });

  it("keeps the skin on its own sheet, for the hair to find", () => {
    expect(SHEETS.skin.head).toBe(0);
  });
});

describe("the painted picture of a face", () => {
  const SIZE = 128;
  const SKIN = [200, 150, 120];
  const photo = (): Pixels => {
    const data = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i++) data.set([...SKIN, 255], i * 4);
    return { size: SIZE, data };
  };
  const at = ({ data }: Pixels, u: number, v: number) => {
    const i = (Math.floor((1 - v) * SIZE) * SIZE + Math.floor(u * SIZE)) * 4;
    return [...data.subarray(i, i + 3)];
  };
  const paint = (features: PlayerFeatures) =>
    paintFace(photo(), { features, bearded: false, hairColor: "#20140c", tint: 1 });

  it("is needed for hair and colors, and not for sizes", () => {
    expect(needsPaint({ jaw: 1, noseWidth: -1, lips: 0.5, hairLength: 1 })).toBe(false);
    for (const one of [
      { beard: "shaved" },
      { hair: "buzz" },
      { eyeColor: "#4d7a3a" },
      { brows: 1 },
    ] as const)
      expect(needsPaint(one)).toBe(true);
  });

  it("darkens the chin for a beard and leaves the forehead and the photograph alone", () => {
    const original = photo();
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const full = paintFace(original, { ...job, features: { beard: "full" } });
    expect(at(full, 0.5, 0.52)[0]).toBeLessThan(120);
    expect(at(full, 0.5, 0.8)).toEqual(SKIN);
    expect(original.data).toEqual(photo().data);
  });

  it("gives the beard its own color, or that of the hair", () => {
    const red = ([r, , b]: number[]) => r - b;
    const own = at(
      paint({ beard: "full", hairColor: "#17120f", beardColor: "#a03010" }),
      0.5,
      0.52,
    );
    const same = at(paint({ beard: "full", hairColor: "#17120f" }), 0.5, 0.52);
    expect(red(own)).toBeGreaterThan(red(same) + 20);
  });

  it("colors only the iris", () => {
    const green = paint({ eyeColor: "#207020" });
    const [r, g] = at(green, 0.263 + 0.011, 0.068);
    expect(g).toBeGreaterThan(r);
    expect(at(green, 0.35, 0.068)).toEqual(SKIN);
  });

  it("flattens the bumps of hair that was shaved off", () => {
    const flat = smoothNormals(photo(), {
      features: { hair: "shaved" },
      bearded: false,
      hairColor: "#000000",
      tint: 1,
    });
    expect(at(flat, 0.5, 0.95)).toEqual([128, 128, 255]);
    expect(at(flat, 0.5, 0.7)).toEqual(SKIN);
  });

  it("reads colors as they are written", () => {
    expect(rgbOf("#0a10ff")).toEqual([10, 16, 255]);
  });
});

describe("somebody with chosen features", () => {
  const look = (features?: PlayerFeatures) => ({
    face: LONG_HAIRED,
    tint: 1,
    beard: { goatee: 0, full: 0, scruff: 0 },
    height: 185,
    bulk: 0,
    softness: 0,
    ...drawKit("ann"),
    ...(features && { features }),
  });

  it("wears hair as one more mesh, but not in a view through their own eyes", async () => {
    const library = await loadCharacterLibrary({
      quality: "high",
      baseUrl: "/",
      faces: [LONG_HAIRED],
    });
    const shown = async (id: string, features?: PlayerFeatures) => {
      await library.welcome([{ id, look: look(features) }]);
      const person = library.create({
        id,
        kind: "player",
        look: { primary: "#14305e", secondary: "#c8102e", home: true, abbreviation: "HAW" },
        jerseyName: "Rivera",
        jerseyNumber: "27",
        head: "cap",
        glove: "none",
        throws: "R",
        catcherGear: false,
      });
      person.setDistance(2);
      const count = () =>
        person.object.children.filter((o) => (o as SkinnedMesh).isSkinnedMesh && o.visible).length;
      return { person, count };
    };
    expect((await shown("t:plain")).count()).toBe(2);
    expect((await shown("t:sizes", { jaw: 1 })).count()).toBe(2);

    const { person, count } = await shown("t:long", {
      hair: "straight",
      hairLength: 1,
      beard: "full",
    });
    expect(count()).toBe(3);
    person.setFace!({ time: 1, intensity: 1, mood: "shouting", lookAt: null });
    const [, skin, hair] = person.object.children.filter(
      (o) => (o as SkinnedMesh).isSkinnedMesh && o.visible,
    ) as SkinnedMesh[];
    expect(hair.morphTargetInfluences).toEqual(skin.morphTargetInfluences);
    expect(hair.morphTargetInfluences!.some((share) => share > 0)).toBe(true);
    person.setHeadless!(true);
    expect(count()).toBe(2);
    person.setDistance(40);
    expect(count()).toBe(2);
    person.setHeadless!(false);
    expect(count()).toBe(3);
    library.dispose();
  });

  it("shares painted pictures, and only throws away what it painted", () => {
    const canvas = () => {
      const size = 64;
      const pixels = () => ({ data: new Uint8ClampedArray(size * size * 4).fill(150) });
      const context = { drawImage: vi.fn(), getImageData: pixels, createImageData: pixels, putImageData: vi.fn() }; // prettier-ignore
      return { width: size, height: size, getContext: () => context };
    };
    vi.stubGlobal("document", { createElement: canvas });
    const photo = { color: new Texture({ width: 64 }), normal: new Texture({ width: 64 }) };
    const spec = { id: "ann", kind: "player" } as const;
    const wearing = (features?: PlayerFeatures) =>
      createIdentity(spec, { face: LONG_HAIRED, tint: 1, beard: [0, 0, 0], features });
    const painted = new PaintedFaces();
    expect(painted.wear(photo, wearing()).color).toBe(photo.color);
    expect(painted.wear(photo, wearing({ lips: 1 })).color).toBe(photo.color);

    const eyes = painted.wear(photo, wearing({ eyeColor: "#4d7a3a" }));
    expect(eyes.color).not.toBe(photo.color);
    expect(eyes.normal).toBe(photo.normal);
    // A slider that only moves the skin paints nothing new.
    expect(painted.wear(photo, wearing({ eyeColor: "#4d7a3a", jaw: 0.3 })).color).toBe(eyes.color);

    const [gone, kept] = [vi.fn(), vi.fn()];
    eyes.color.addEventListener("dispose", gone);
    photo.normal.addEventListener("dispose", kept);
    eyes.release();
    eyes.release();
    expect(gone).not.toHaveBeenCalled();
    painted.dispose();
    expect(gone).toHaveBeenCalledOnce();
    expect(kept).not.toHaveBeenCalled();
  });
});
