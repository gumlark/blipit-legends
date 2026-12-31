import { HEADGEAR_SURFACES, headgearAtPitch } from "@blipit/engine";
import { REST_SKELETON } from "@blipit/scene3d/motion";
import { publicFile } from "@blipit/scene3d/publicFiles";
import {
  type CharacterAssets,
  loadCharacterAssets,
  type PartGeometry,
} from "@blipit/scene3d/renderer/characters/assets";
import RAPIER, { type Shape } from "@dimforge/rapier3d-compat";
import { readFileSync } from "node:fs";
import path from "node:path";
import { format } from "prettier";
import { Texture, TextureLoader } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** What a ball hits has to be what is drawn. After a change to a model, run this with -u. */

type Point = [x: number, y: number, z: number];
type Kind = keyof typeof HEADGEAR_SURFACES;
/** A usual face. The others are up to about 2 cm off, mostly at the back of the head. */
const FACE = "sports-male-01";
/** Metres that a hull may be short of the model, in any direction. */
const SHORT = 0.002;
const BALL = 0.0368;

let assets: CharacterAssets;
beforeAll(async () => {
  await RAPIER.init();
  const folder = publicFile("broadcast/characters");
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(folder, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  assets = await loadCharacterAssets({ quality: "high", baseUrl: "/", faces: [FACE] });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const partOf = (name: string): PartGeometry =>
  name === "head"
    ? assets.faces.get(FACE)!.heads.get("near")!
    : assets.levels.get("near")!.get(name)!;

/** The joint between neck and skull of the models. */
const BONE = REST_SKELETON.bones.head.position;
const pointsOf = ({ position }: PartGeometry): Point[] =>
  Array.from(
    { length: position.length / 3 },
    (_, i) => [0, 1, 2].map((axis) => position[3 * i + axis] - BONE[axis]) as Point,
  );

const directions = (count: number): Point[] =>
  Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * i + 1) / count;
    const across = Math.sqrt(1 - y * y);
    return [Math.cos(i * 2.399963) * across, y, Math.sin(i * 2.399963) * across];
  });
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The fewest points, more or less, whose hull is as good as that of all. In mm. */
const hullOf = (model: Point[], twins = true): number[] => {
  const all = twins ? model.flatMap(([x, y, z]): Point[] => [[x, y, z], [-x, y, z]]) : model; // prettier-ignore
  const ways = directions(1500);
  const farthest = ways.map((way) => all.reduce((a, b) => (dot(b, way) > dot(a, way) ? b : a)));
  const reached = ways.map(() => -Infinity);
  const chosen = new Map<string, number[]>();
  for (;;) {
    const short = ways.map((way, i) => dot(farthest[i], way) - reached[i]);
    const worst = short.indexOf(Math.max(...short));
    if (short[worst] <= SHORT) return [...chosen.values()].flat();
    const [x, y, z] = farthest[worst].map((value) => Math.round(value * 1000));
    for (const point of twins && x !== 0
      ? [
          [x, y, z],
          [-x, y, z],
        ]
      : [[x, y, z]]) {
      // prettier-ignore
      chosen.set(point.join(), point);
      const metres = point.map((value) => value / 1000) as Point;
      ways.forEach((way, i) => (reached[i] = Math.max(reached[i], dot(metres, way))));
    }
  }
};

it("has the points of the models", async () => {
  const [helmet, shell, mask, head] = ["helmet", "catcher_helmet", "mask", "head"].map((name) =>
    pointsOf(partOf(name)),
  );
  // One hull each would fill the space under a brim and in front of a face.
  const points: Record<Kind, number[][]> = {
    helmet: [
      helmet.filter(([, y, z]) => y > 0.066 && z < 0.13),
      helmet.filter(([, y, z]) => y < 0.09 && z < -0.03),
      helmet.filter(([x, y]) => x > 0.06 && y < 0.07),
      helmet.filter(([, y, z]) => y < 0.1 && z > 0.1),
    ].map((piece) => hullOf(piece, false)),
    // Its bill is behind.
    mask: [
      mask,
      shell.filter(([, y]) => y > 0.095),
      shell.filter(([, y, z]) => y < 0.12 && z > -0.1),
      shell.filter(([, y, z]) => y < 0.08 && z < -0.08),
    ].map((piece) => hullOf(piece)),
    // Without the ears, which give way.
    head: [
      head.filter(([x, y]) => y > 0.04 && Math.abs(x) < 0.078),
      head.filter(([x, y]) => y > -0.056 && y < 0.07 && Math.abs(x) < 0.078),
    ].map((piece) => hullOf(piece)),
  };
  const text = await format(
    `/**
 * Hulls around the drawn helmets, masks and heads: x, y and z of each point in mm from the joint
 * between neck and skull, the face along z and the left ear along x. Made from the 3D models by
 * headgearShapes.integration.test.ts of packages/broadcast, with -u. Don't change them by hand.
 */
export const HEADGEAR_POINTS: Record<"helmet" | "mask" | "head", readonly (readonly number[])[]> =
  ${JSON.stringify(points)};`,
    { parser: "typescript", printWidth: 100 },
  );
  await expect(text).toMatchFileSnapshot("../../../engine/src/physics/headgearPoints.ts");
});

describe("a ball stops where the picture shows something", () => {
  const NONE = { x: 0, y: 0, z: 0, w: 1 };
  const HERE = { x: 0, y: 0, z: 0 };
  const drawn = (name: string): Shape => {
    const part = partOf(name);
    return new RAPIER.TriMesh(
      new Float32Array(pointsOf(part).flat()),
      new Uint32Array(part.index!),
    );
  };
  const solid = (kind: Kind): Shape[] =>
    headgearAtPitch([{ who: "batter", bats: "R" }, { who: "catcher" }])
      .find((gear) => gear.kind === kind)!
      .parts.map(
        ({ shape }) =>
          new RAPIER.ConvexPolyhedron(
            new Float32Array(shape.points.flatMap(({ x, y, z }) => [x, y, z])),
            null,
          ),
      );

  it.each([
    ["a batter's", ["helmet", "head"], ["helmet", "head"]],
    ["a catcher's", ["mask", "catcher_helmet", "head"], ["mask"]],
    ["a pitcher's", ["head"], ["head"]],
  ] as const)("on %s head", (_, models, kinds) => {
    const picture = models.map(drawn);
    const body = kinds.flatMap(solid);
    const ball = new RAPIER.Ball(BALL);
    const off: number[] = [];
    // Toward the eyes, the forehead, an ear and the crown, from everywhere but below.
    for (const aim of [[0, 0.03, 0.07], [0, 0.09, 0.03], [0.05, 0.05, 0.02], [0, 0.12, 0]]) // prettier-ignore
      for (const [x, y, z] of directions(200)) {
        if (y < -0.1) continue;
        const from = { x: aim[0] + 0.6 * x, y: aim[1] + 0.6 * y, z: aim[2] + 0.6 * z };
        const way = { x: -x, y: -y, z: -z };
        const stops = (shapes: Shape[]) =>
          Math.min(
            ...shapes.map(
              (shape) =>
                ball.castShape(from, NONE, way, shape, HERE, NONE, HERE, 0, 1.2, true)
                  ?.time_of_impact ?? Infinity,
            ),
          );
        const [seen, felt] = [stops(picture), stops(body)];
        expect(seen).toBeLessThan(1.2);
        expect(felt).toBeLessThan(1.2);
        // How far from the other one the ball is when it touches the first.
        const at = [0, 1, 2].map(
          (i) => [from.x, from.y, from.z][i] - [x, y, z][i] * Math.min(seen, felt),
        );
        const spot = { x: at[0], y: at[1], z: at[2] };
        const gaps = (felt < seen ? picture : body).map((shape) => {
          const { point } = shape.projectPoint(HERE, NONE, spot, true)!;
          return Math.hypot(point.x - spot.x, point.y - spot.y, point.z - spot.z) - BALL;
        });
        off.push(Math.min(...gaps));
      }
    off.sort((a, b) => a - b);
    const share = (part: number) => off[Math.floor(part * (off.length - 1))];
    expect(share(0.5)).toBeLessThan(0.0015);
    expect(share(0.9)).toBeLessThan(0.006);
    // Beside the nose, and where a guard has a hole for the ear.
    expect(share(1)).toBeLessThan(0.02);
  });
});
