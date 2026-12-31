import {
  type InstancedBufferGeometry,
  type Mesh,
  PerspectiveCamera,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";

import { surfaceAt } from "../../field/playingSurface";
import { STATIONS } from "../cameras/stations";
import { GROUND_DECLARATIONS, TURF_FLOOR } from "./groundShader";
import { distanceToWall } from "./layout";
import { createTurf, DOT, LAWNS, LEVELS } from "./turf";
import { rowsInView, type TurfRows } from "./turfView";

/** The shader's own rule for where grass grows, run here, without the ragged edge. */
const turfEdge = (() => {
  const body = /float turfEdge\(vec2 p\) \{([\s\S]*?)\n\}/.exec(TURF_FLOOR)![1]!;
  const square = /float turfSquare\(float a, float b\) \{([\s\S]*?)\n\}/.exec(TURF_FLOOR)![1]!;
  const js = (glsl: string): string =>
    glsl
      .replace(/ {2}vec4 .*;\n/g, "")
      .replace(/float ragged = .*;/, "float ragged = 0.0;")
      .replace(/textureLod\(wallMap.*\)\.r/, "wallAt(p.x, p.y)")
      .replace(/length\(p - vec2\((.*?), (.*?)\)\)/g, "hypot(p.x - $1, p.y - $2)")
      .replace(/length\(p\)/g, "hypot(p.x, p.y)")
      .replace(/length\(vec2\((.*?), (.*?)\)\)/g, "hypot($1, $2)")
      .replace(/- -/g, "+ ")
      .replace(/\bfloat /g, "let ");
  return new Function(
    "wallAt",
    `const { min, max, abs, hypot } = Math;
    const turfSquare = (a, b) => {${js(square)}};
    return (p) => {${js(body)}};`,
  )(distanceToWall) as (p: { x: number; y: number }) => number;
})();

const lawn = (look = LAWNS.medium) => createTurf({ detailMap: { value: new Texture() } }, look);

/** A camera from here to there, for a picture of 1080 dots from top to bottom. */
const lens = (from: number[], to: number[], fov: number, aspect = 16 / 9): PerspectiveCamera => {
  const camera = new PerspectiveCamera(fov, aspect);
  camera.position.set(from[0]!, from[1]!, from[2]!);
  camera.lookAt(to[0]!, to[1]!, to[2]!);
  camera.updateMatrixWorld();
  return camera;
};
const renderer = { getRenderTarget: () => ({ height: 1080 }) } as never;

/** How many tufts each level draws. */
const seenFrom = (camera: PerspectiveCamera, look = LAWNS.medium): number[] => {
  const turf = lawn(look);
  turf.place.call(turf.meshes[0]!, renderer, null!, camera, null!, null!, null!);
  return turf.meshes.map((mesh: Mesh) => (mesh.geometry as InstancedBufferGeometry).instanceCount);
};

/** Where on the ground a dot of the picture lies, and how far from the camera. */
const groundAt = (camera: PerspectiveCamera, u: number, v: number) => {
  const { position } = camera;
  const way = new Vector3(u, v, 0.5).unproject(camera).sub(position).normalize();
  if (way.y >= 0) return null;
  const far = -position.y / way.y;
  return { x: position.x + way.x * far, z: position.z + way.z * far, far };
};
/** Whether the shader draws the cell that this spot lies in. */
const draws = (view: TurfRows, cell: number, x: number, z: number): boolean => {
  const [on, across] = view.alongX ? [z, x] : [x, z];
  const row = Math.floor(on / cell / view.every);
  const nth = row - view.first / view.every;
  const begins = Math.floor((view.start + view.slope * nth * view.every * cell) / cell);
  const col = Math.floor(across / cell) - begins;
  return nth >= 0 && nth < view.rows && col >= 0 && col < view.cells;
};

/** Seats, television cameras and somebody down on the grass, near and with a long lens, wide and upright. */
const VIEWS = [
  ...Object.values(STATIONS).map((at) => [[...at], [4, 0, -40]] as const),
  [[0, 7, 15], [0, 0, -30]], // prettier-ignore
  [[45, 12, -10], [-10, 0, -60]], // prettier-ignore
  [[20, 0.4, -60], [30, 0, -61]], // prettier-ignore
  [[20, 1.6, -60], [20.1, 0, -60]], // prettier-ignore
  [[-12, 3, -60], [-16, 0, -56]], // prettier-ignore
].flatMap(([from, to]) =>
  [2, 6, 20, 45, 74].flatMap((fov) => [16 / 9, 9 / 19].map((aspect) => lens([...from!], [...to!], fov, aspect))),
); // prettier-ignore

describe("the blades of grass", () => {
  it("grow exactly where the field is grass", () => {
    let [grass, dirt] = [0, 0];
    for (let x = -80; x <= 80; x += 0.7)
      for (let z = -125; z <= 12; z += 0.7) {
        if (distanceToWall(x, z) < 0.3) continue;
        const surface = surfaceAt([x, z]);
        // Chalk lies on both.
        if (surface === "chalk") continue;
        const edge = turfEdge({ x, y: z });
        if (Math.abs(edge) < 0.02) continue;
        expect([x, z, edge > 0]).toEqual([x, z, surface === "grass"]);
        if (surface === "grass") grass++;
        else dirt++;
      }
    expect(grass).toBeGreaterThan(5000);
    expect(dirt).toBeGreaterThan(1000);
  });

  it("have the color of the painted grass under them", () => {
    const tone = /grass = vec3\(([^)]*)\)/;
    expect(tone.exec(TURF_FLOOR)![1]).toBe(tone.exec(GROUND_DECLARATIONS)![1]);
    for (const rule of [
      /dry = smoothstep\(.*;/,
      /dry \+= \(1\.0 - smoothstep\(0\.4.*;/,
      /grass \*= vec3\(1\.0\) \+ lie \* .*;/,
      /float soaked = .*;/,
    ])
      expect(rule.exec(TURF_FLOOR)![0]).toBe(rule.exec(GROUND_DECLARATIONS)![0]);
  });

  it("show the same mowing as the painted grass, checks too", () => {
    const checks = /lie = (lie \* 0\.8 \+ .*?);/;
    const painted = checks.exec(GROUND_DECLARATIONS)![1]!;
    expect(checks.exec(TURF_FLOOR)![1]).toBe(
      painted.replace("stripe(p.y + sway, 4.6, soft)", "laidBy(p.y, 4.6)"),
    );
  });

  it("stand wherever the ground looks large, from a seat with a long lens too, and never in a wide shot", () => {
    const down = (metres: number, fov = 30) =>
      seenFrom(lens([20, metres, -60], [20, 0, -60 - metres], fov)).map((count) => count > 0);
    expect(down(0.4)).toEqual([true, false, false, false]);
    expect(down(1)).toEqual([true, true, false, false]);
    expect(down(2)).toEqual([false, true, true, false]);
    expect(down(12)).toEqual([false, false, false, true]);
    expect(down(30)).toEqual([false, false, false, false]);
    // From a seat 45 metres away: with the naked eye, and through binoculars.
    const seat = (fov: number) => seenFrom(lens([0, 7, 15], [0, 0, -30], fov));
    expect(seat(40)).toEqual([0, 0, 0, 0]);
    expect(seat(5)[3]).toBeGreaterThan(1000);
    expect(seat(2)[1]).toBeGreaterThan(1000);
  });

  it("fill all of the picture where they are due, whatever the lens: no islands", () => {
    let spots = 0;
    for (const camera of VIEWS) {
      const dot = (2 * Math.tan((camera.fov * Math.PI) / 360)) / 1080;
      for (let level = 0; level < LEVELS; level++) {
        const cell = 0.03 * 2 ** level;
        const far = (DOT * 2 ** level) / dot;
        const near = level ? 0.3 * far : 0;
        const view = rowsInView(camera, {
          cell,
          near,
          far,
          most: 20000,
          spread: 0.11 * 2 ** level,
        });
        for (let u = -0.98; u < 1; u += 0.14)
          for (let v = -0.98; v < 1; v += 0.14) {
            const spot = groundAt(camera, u, v);
            if (!spot || spot.far > far || spot.far < near) continue;
            spots++;
            expect(view).not.toBeNull();
            expect(draws(view!, cell, spot.x, spot.z)).toBe(true);
          }
      }
    }
    expect(spots).toBeGreaterThan(5000);
  });

  it("never cost more than their setting allows", () => {
    for (const look of Object.values(LAWNS))
      for (const camera of VIEWS)
        seenFrom(camera, look).forEach((count, level) => {
          expect(count).toBeLessThanOrEqual(Math.round(look.tufts * (level ? 2.6 : 1)));
        });
  });

  it("skip rows by halves when a view runs too far across the lawn, and not at once", () => {
    const camera = lens([0, 4, 15], [0, 0, -30], 3);
    const view = (most: number) => rowsInView(camera, { cell: 0.05, near: 0, far: 90, most, spread: 0.2 })!; // prettier-ignore
    let last = view(500);
    const steps = new Set<number>();
    for (let most = 500; most < 200_000; most *= 1.01) {
      const next = view(most);
      expect(Number.isInteger(next.first / next.every)).toBe(true);
      const thick = ({ every, between }: TurfRows): number => (1 + between) / every;
      expect(Math.abs(Math.log2(thick(next) / thick(last)))).toBeLessThan(0.05);
      steps.add(next.every);
      last = next;
    }
    expect(Math.min(...steps)).toBe(1);
    expect(steps.size).toBeGreaterThan(4);
  });

  it("get cheaper with every lower setting", () => {
    const cost = (look: (typeof LAWNS)["low"]): number =>
      createTurf({ detailMap: { value: new Texture() } }, look).meshes.reduce(
        (sum, { geometry }) => {
          const { index, instanceCount } = geometry as InstancedBufferGeometry;
          return sum + (index!.count / 3) * instanceCount;
        },
        0,
      );
    const { low, medium, high, ultra } = LAWNS;
    const [least, ...others] = [low, medium, high, ultra].map((look) => cost(look) / 1000);
    expect(least).toBeLessThan(320);
    expect(others.map(Math.round)).toEqual([756, 1426, 2246]);
    const thick = ({ wide, blades, tufts }: (typeof LAWNS)["low"]): number => wide * blades * tufts;
    // Fewer blades are wider, so that the ground between them stays covered.
    expect(thick(low)).toBeGreaterThan(0.35 * thick(high));
  });
});
