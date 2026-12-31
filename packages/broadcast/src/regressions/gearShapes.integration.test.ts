import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { cross, dot, length, normalize, scale, sub } from "@blipit/scene3d/motion/vec";
import { publicFile } from "@blipit/scene3d/publicFiles";
import { loadCharacterAssets, type PartGeometry } from "@blipit/scene3d/renderer/characters/assets";
import { settleHead } from "@blipit/scene3d/renderer/characters/head";
import { CENTER, type Gear } from "@blipit/scene3d/timeline/headgear";
import { readFileSync } from "node:fs";
import path from "node:path";
import { format } from "prettier";
import { Texture, TextureLoader } from "three";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

/** What falls has to be what is drawn. After a change to a model, run this with -u. */

const KINDS = ["mask", "hockey", "helmet", "cap"] as const;
/** The parts of a model that are one thing. */
const PARTS: Record<Gear, readonly string[]> = {
  mask: ["mask"],
  hockey: ["hockey_shell", "hockey_cage"],
  helmet: ["helmet"],
  cap: ["cap"],
};
/** Metres that a hull may be short of the model, in any direction. */
const SHORT = 0.003;
/** Share of a part that stops air: a helmet has two walls, and a cage is mostly open. */
const STOPS: Record<Gear, number> = { mask: 0.5, hockey: 0.6, helmet: 0.6, cap: 1 };
/** The same for straps. Each piece weighs as much as it stops, and elastic is light. */
const STRAPS = 0.1;

interface Model {
  points: Vec3[];
  triangles: Vec3[];
}
const models = {} as Record<Gear, Model>;

beforeAll(async () => {
  const folder = publicFile("broadcast/characters");
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(folder, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  const { levels } = await loadCharacterAssets({
    quality: "high",
    baseUrl: "/",
    faces: ["sports-male-01"],
  });
  for (const kind of KINDS) {
    const three = <T>(list: ArrayLike<number>): T[] =>
      Array.from({ length: list.length / 3 }, (_, i) =>
        Array.from({ length: 3 }, (_, k) => list[3 * i + k]),
      ) as T[];
    models[kind] = { points: [], triangles: [] };
    for (const part of PARTS[kind]) {
      const { position, index } = levels.get("near")!.get(part) as PartGeometry;
      const { points, triangles } = models[kind];
      const before = points.length;
      triangles.push(...three<Vec3>(index).map((corners) => corners.map((i) => i + before) as unknown as Vec3)); // prettier-ignore
      // As it sits on a head, which is where it is drawn.
      points.push(...three<Vec3>(settleHead(position)).map((point) => sub(point, CENTER[kind])));
    }
  }
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const WAYS = Array.from({ length: 400 }, (_, i): Vec3 => {
  const y = 1 - (2 * i + 1) / 400;
  const across = Math.sqrt(1 - y * y);
  return [Math.cos(i * 2.399963) * across, y, Math.sin(i * 2.399963) * across];
});

/** The fewest points, more or less, whose hull is as good as that of all. */
const hullOf = (all: Vec3[]): Vec3[] => {
  const farthest = WAYS.map((way) => all.reduce((a, b) => (dot(b, way) > dot(a, way) ? b : a)));
  const reached = WAYS.map(() => -Infinity);
  const chosen: Vec3[] = [];
  for (;;) {
    const short = WAYS.map((way, i) => dot(farthest[i], way) - reached[i]);
    const worst = short.indexOf(Math.max(...short));
    if (short[worst] <= SHORT) return chosen;
    chosen.push(farthest[worst]);
    WAYS.forEach((way, i) => (reached[i] = Math.max(reached[i], dot(farthest[worst], way))));
  }
};

const third = (value: number, edge: number) => (value > edge ? 1 : value < -edge ? -1 : 0);
/** Which eighth of the way round, seen from above a point `behind` its middle. */
const eighth = ([x, , z]: Vec3, behind: number): number =>
  Math.floor((Math.atan2(x, z + behind) / (2 * Math.PI) + 0.5) * 8 + 0.5) % 8;
/** Which piece a spot belongs to. A hollow thing needs several, each without a hollow. */
const pieceAt: Record<Gear, (spot: Vec3) => string> = {
  mask: (spot) => {
    const [x, y, z] = spot;
    // The harness goes around the shell and over it.
    if (y > 0.12) return `strap${z < -0.17 ? 0 : z < -0.08 ? 1 : 2}`;
    if (z < -0.06) return `strap${z < -0.15 ? "back" : "side"}${third(x, 0.05)}`;
    return (y > 0.04 ? "t" : y < -0.04 ? "c" : "m") + third(x, 0.03);
  },
  hockey: (spot) => {
    const [x, y, z] = spot;
    // Bars and chin in front, and the shell around the hollow for the head.
    if (z > 0.1 && y < 0.05) return (y < -0.06 ? "chin" : y < 0 ? "low" : "high") + third(x, 0.04);
    const round = eighth(spot, 0);
    return y > 0.09 ? `top${round >> 1}` : (y > 0 ? "b" : "a") + round;
  },
  helmet: (spot) => {
    const [x, y, z] = spot;
    if (z > 0.098 && y < 0.045 && Math.abs(x) < 0.09) return `brim${third(x, 0.03)}`;
    if (y < -0.045 && x > 0.05) return `flap${z > -0.03 ? 1 : 0}`;
    const round = eighth(spot, 0.05);
    return y > 0.085 ? `top${round >> 1}` : (y > 0.03 ? "b" : "a") + round;
  },
  cap: (spot) => {
    const [x, y, z] = spot;
    if (z > 0.075 && y < 0) return `brim${third(x, 0.025)}`;
    const round = eighth(spot, 0.04);
    return y > 0.035 ? `top${round >> 1}` : (y > -0.03 ? "b" : "a") + round;
  },
};

const mm = (point: Vec3): number[] => point.map((value) => Math.round(value * 1000));

const piecesOf = (kind: Gear) => {
  const { points, triangles } = models[kind];
  const pieces = new Map<string, { points: Vec3[]; out: Vec3; middle: Vec3; area: number }>();
  for (const [a, b, c] of triangles.map((corners) => corners.map((i) => points[i]))) {
    const spot = a.map((value, i) => (value + b[i] + c[i]) / 3) as unknown as Vec3;
    const name = pieceAt[kind](spot);
    const piece = pieces.get(name) ?? { points: [], out: [0, 0, 0], middle: [0, 0, 0], area: 0 };
    pieces.set(name, piece);
    piece.points.push(a, b, c);
    const faces = scale(cross(sub(b, a), sub(c, a)), 0.5);
    // Only the outside meets the air.
    const outward: Vec3 = name.startsWith("brim")
      ? [0, 1, 0]
      : [spot[0], Math.max(0, spot[1]), spot[2] + 0.045];
    if (dot(faces, outward) <= 0) continue;
    const area = length(faces);
    const plus = (sum: Vec3, more: Vec3, share: number) =>
      sum.map((value, i) => value + more[i] * share) as unknown as Vec3;
    piece.area += area;
    piece.out = plus(piece.out, faces, 1);
    piece.middle = plus(piece.middle, spot, area);
  }
  return [...pieces]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, piece]) => ({
      soft: kind === "cap" && /^(b|top)\d/.test(name),
      hull: hullOf(piece.points).flatMap(mm),
      panel: [
        ...mm(scale(piece.middle, 1 / (piece.area || 1))),
        ...normalize(piece.out).map((value) => Number(value.toFixed(2))),
        Math.round(length(piece.out) * 1e4 * (name.startsWith("strap") ? STRAPS : STOPS[kind])),
      ],
    }));
};

/** Points around the crown of a cap, in rings from the band up. */
const AROUND = 12;
const RINGS = [2, 25, 48, 70];
const crownOf = () => {
  const { points, triangles } = models.cap;
  const from: Vec3 = [0, -0.032, -0.035];
  const corners = triangles.map((list) => list.map((i) => points[i]) as [Vec3, Vec3, Vec3]);
  const cloth = corners.filter(
    ([a, b, c]) => !((a[2] + b[2] + c[2]) / 3 > 0.075 && a[1] + b[1] + c[1] < 0),
  );
  /** How far the cloth is that way, metres, or 0. */
  const reach = (way: Vec3): number => {
    let farthest = 0;
    for (const [a, b, c] of cloth) {
      const [u, v, s] = [sub(b, a), sub(c, a), sub(from, a)];
      const h = cross(way, v);
      const whole = dot(u, h);
      if (Math.abs(whole) < 1e-12) continue;
      const q = cross(s, u);
      const [first, second] = [dot(s, h) / whole, dot(way, q) / whole];
      if (first < -1e-6 || second < -1e-6 || first + second > 1 + 1e-6) continue;
      farthest = Math.max(farthest, dot(v, q) / whole);
    }
    return farthest;
  };
  const cage: Vec3[] = [];
  const add = (way: Vec3, metres: number) =>
    cage.push(from.map((value, i) => value + way[i] * metres) as unknown as Vec3);
  for (const degrees of RINGS)
    for (let i = 0; i < AROUND; i++) {
      const round = (i / AROUND) * 2 * Math.PI;
      // Above the bill the band begins a little higher.
      for (let up = (degrees * Math.PI) / 180; ; up += 0.02) {
        const way: Vec3 = [
          Math.sin(round) * Math.cos(up),
          Math.sin(up),
          Math.cos(round) * Math.cos(up),
        ];
        const metres = reach(way);
        if (metres === 0) continue;
        add(way, metres);
        break;
      }
    }
  add([0, 1, 0], reach([0, 1, 0]));
  const sewn: number[] = [];
  for (let ring = 0; ring < RINGS.length - 1; ring++)
    for (let i = 0; i < AROUND; i++) {
      const [a, b] = [ring * AROUND + i, ring * AROUND + ((i + 1) % AROUND)];
      sewn.push(a, b, a + AROUND, b, b + AROUND, a + AROUND);
    }
  const last = (RINGS.length - 1) * AROUND;
  for (let i = 0; i < AROUND; i++) sewn.push(last + i, last + ((i + 1) % AROUND), last + AROUND);
  return { held: AROUND, points: cage.flatMap(mm), triangles: sewn };
};

it("has the shape of what is drawn", async () => {
  const shapes = { ...Object.fromEntries(KINDS.map((kind) => [kind, piecesOf(kind)])), crown: crownOf() }; // prettier-ignore
  const file = `/**
 * Masks, helmets and caps for physics, in mm around their middle: pieces without a hollow, each with
 * a panel that meets the air (its middle, the way it faces, and cm²), and the cloth of a cap's crown.
 * Made from the models by packages/broadcast/src/regressions/gearShapes.integration.test.ts. Don't edit.
 */
interface Piece {
  soft: boolean;
  hull: readonly number[];
  panel: readonly number[];
}
interface Crown {
  /** So many of its first points are sewn to the band. */
  held: number;
  points: readonly number[];
  triangles: readonly number[];
}
export const GEAR_SHAPES: Readonly<Record<"mask" | "hockey" | "helmet" | "cap", readonly Piece[]>> & {
  crown: Crown;
} = ${JSON.stringify(shapes)};
`;
  const pretty = await format(file, { parser: "typescript", printWidth: 100 });
  await expect(pretty).toMatchFileSnapshot("../../../scene3d/src/physics/gearShapes.ts");
}, 60_000);
