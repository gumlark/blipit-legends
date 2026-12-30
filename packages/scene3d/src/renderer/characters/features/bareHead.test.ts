import { HAIR_STYLES, PLAYER_FACES, type PlayerFeatures } from "@blipit/league";
import { readFileSync } from "node:fs";
import path from "node:path";
import { type BufferGeometry, Texture, TextureLoader } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { assemble } from "../assemble";
import { type CharacterAssets, loadCharacterAssets, type PartGeometry } from "../assets";
import { createIdentity } from "../identity";
import { SKULL } from "../tuck";
import { withCrown } from "./crown";
import { atOnce } from "./growing";
import { growHair } from "./hair";
import { Shirt } from "./shirt";
import { skullRadius, withoutHair } from "./skull";

const FOLDER = path.resolve("public/broadcast/characters");
const DEGREES = 180 / Math.PI;
/** Where a cap's edge sits: nothing may start or end there on a bare head. */
const CAP_EDGE = 1.745;
let assets: CharacterAssets;
let shirt: Shirt;

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(FOLDER, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  assets = await loadCharacterAssets({ quality: "high", baseUrl: "/" });
  shirt = new Shirt(
    assemble(assets.levels.get("near")!, [{ part: "jersey" }, { part: "collar" }], { paints: {} } as never, {}, true), // prettier-ignore
  );
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Mesh = Pick<PartGeometry, "position" | "index">;
/** The upper half of a head in patches of about 3 cm: which of them a ray from the middle meets. */
const patches = Array.from({ length: 6 }, (_, row) => 22 + row * 13).flatMap((up) => {
  const count = Math.max(3, Math.round(18 * Math.cos(up / DEGREES)));
  return Array.from({ length: count }, (_, i) => [(i / count) * 360 - 179, up] as const);
});
const holesIn = ({ position, index }: Mesh): string[] => {
  const corner = (i: number) => SKULL.map((middle, k) => position[index[i] * 3 + k] - middle);
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; // prettier-ignore
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sides: number[][][] = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
    if (Math.max(a[1], b[1], c[1]) < 0) continue;
    sides.push([cross(a, b), cross(b, c), cross(c, a)]);
  }
  const isOpen = (around: number, up: number) => {
    const [a, u] = [around / DEGREES, up / DEGREES];
    const out = [Math.sin(a) * Math.cos(u), Math.sin(u), Math.cos(a) * Math.cos(u)];
    return !sides.some((planes) => planes.every((plane) => dot(plane, out) > -1e-9));
  };
  // A ray can slip through the seam between two triangles, but not three rays side by side.
  return patches
    .filter(([around, up]) => [0, 0.7, -0.6].every((aside) => isOpen(around + aside, up + aside)))
    .map(([around, up]) => `${around.toFixed(0)} ${up}`);
};
const hairOn = (features: PlayerFeatures, face = PLAYER_FACES[0].face): BufferGeometry[] => {
  const { cropped, heads } = assets.faces.get(face)!;
  const parts = new Map([["head", withoutHair((cropped ?? heads).get("near")!)]]);
  const skin = assemble(parts, [{ part: "head" }], { paints: {} } as never, {}, false);
  const grown = growHair({ skin, features, hairColor: 0x332211, level: "near", quality: "high", hat: null, shirt }); // prettier-ignore
  return Object.values(atOnce(grown)).flatMap((piece) => (piece ? [piece.geometry] : []));
};

describe("a head without a hat", () => {
  it("has a whole skull, whoever it is and whatever hair he chose", () => {
    expect(assets.faces.size).toBeGreaterThanOrEqual(PLAYER_FACES.length);
    for (const [name, { heads, cropped }] of assets.faces)
      for (const [level, head] of heads) {
        expect(holesIn(head), `${name} ${level}`).toEqual([]);
        const shaved = withoutHair((cropped ?? heads).get(level)!);
        expect(holesIn(shaved), `${name} ${level}, shaved`).toEqual([]);
      }
  });

  it("is closed on top when the photograph ended under a hat", () => {
    const whole = assets.faces.get("male-adult-15")!.heads.get("near")!;
    const isAdded = (i: number) => whole.position[i * 3 + 1] > 1.805;
    const cut = { ...whole, index: whole.index.filter((_, i, all) => ![0, 1, 2].some((k) => isAdded(all[i - (i % 3) + k]))) }; // prettier-ignore
    expect(holesIn(cut).length).toBeGreaterThan(3);
    // Somebody whose head is whole already keeps it as it is.
    expect(withCrown(whole, "near")).toBe(whole);
  });

  it("shows no black corner of a photograph on top", () => {
    for (const [name, { heads, cropped }] of assets.faces)
      // On his own he grows other hair as soon as nothing covers it.
      for (const head of (name === "sports-male-03" ? cropped! : heads).values())
        for (let i = 0; i < head.count; i++) {
          const [beside, v] = [Math.abs(head.uv[i * 2] - 0.5), head.uv[i * 2 + 1]];
          // The corners are empty above a slanted line, which starts at the back of the head.
          if (v > 0.9) expect(beside, `${name} at ${v}`).toBeLessThan(0.48 - (v - 0.9));
        }
  });

  it("has no point of hair left above an ear when it is shaved", () => {
    for (const [name, { heads, cropped }] of assets.faces) {
      const { count, position, uv } = withoutHair((cropped ?? heads).get("near")!);
      for (let i = 0; i < count; i++) {
        const [beside, v] = [Math.abs(uv[i * 2] - 0.5), uv[i * 2 + 1]];
        if (beside < 0.23 || beside > 0.31 || v < 0.67 || v > 0.72) continue;
        const [x, y, z] = SKULL.map((middle, k) => position[i * 3 + k] - middle);
        const [around, up] = [Math.atan2(x, z), Math.atan2(y, Math.hypot(x, z))];
        const over = Math.hypot(x, y, z) - skullRadius(around * DEGREES, up * DEGREES);
        expect(over, `${name} at ${beside}, ${v}`).toBeLessThan(0.0145);
      }
    }
  });

  it("has no whole picture of hair for three men, so theirs grows", () => {
    const wearing = (face: string, head: "cap" | "none", features?: PlayerFeatures) =>
      createIdentity({ id: "a", kind: "player", head }, { face, tint: 1, beard: 0, features } as never).features; // prettier-ignore
    for (const face of ["male-adult-15", "pilot-male-02", "sports-male-03"]) {
      expect(wearing(face, "cap")).toBeUndefined();
      expect(wearing(face, "none")?.hair).toBe("straight");
      expect(wearing(face, "none", { hair: "buzz" })).toEqual({ hair: "buzz" });
    }
    expect(wearing(PLAYER_FACES[0].face, "none")).toBeUndefined();
  });

  it.each(HAIR_STYLES.filter((style) => style !== "shaved"))(
    "has %s hair all over the top, at every length",
    (hair) => {
      for (const hairLength of [0, 0.3, 0.6, 1]) {
        const seen = new Set<string>();
        for (const { attributes } of hairOn({ hair, hairLength }))
          for (let i = 0; i < attributes.position.count; i++) {
            const [x, y, z] = SKULL.map((m, k) => attributes.position.getComponent(i, k) - m);
            const up = Math.atan2(y, Math.hypot(x, z)) * DEGREES;
            seen.add(`${Math.floor((Math.atan2(x, z) * DEGREES) / 45)} ${Math.floor(up / 15)}`);
          }
        // From the crown down past the edge of a cap, except for the forehead.
        for (let row = 1; row <= 4; row++)
          for (const side of [-4, -3, 2, 3])
            expect(seen.has(`${side} ${row}`), `${hairLength}: ${side} ${row}`).toBe(true);
      }
    },
  );

  it.each(["straight", "curly", "dreadlocks"] as const)(
    "has long %s hair that starts well above where the cap was",
    (hair) => {
      const long = hairOn({ hair, hairLength: 1 });
      const tops = long.map(({ attributes }) => {
        let top = 0;
        for (let i = 0; i < attributes.position.count; i++)
          top = Math.max(top, attributes.position.getY(i));
        return top;
      });
      for (const top of tops) {
        expect(top).toBeGreaterThan(CAP_EDGE + 0.06);
        // And lies on the head: no higher than hair is thick.
        expect(top).toBeLessThan(1.9);
      }
    },
  );
});
