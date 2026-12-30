import { type InstancedBufferGeometry, type Mesh, PerspectiveCamera, Texture } from "three";
import { describe, expect, it } from "vitest";

import { surfaceAt } from "../../field/playingSurface";
import { STATIONS } from "../cameras/stations";
import { GROUND_DECLARATIONS, TURF_FLOOR } from "./groundShader";
import { distanceToWall } from "./layout";
import { createTurf, DOT, LAWNS, REACH } from "./turf";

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

const blades = () =>
  createTurf({ detailMap: { value: new Texture() } }, { ...LAWNS.high, blades: 2, tufts: 10 });

/** What each level would draw for a camera this high above the grass, 1080 dots of picture below it. */
const seenFrom = (metres: number, fov = 30, [x, z] = [20, -60]) => {
  const turf = blades();
  const camera = new PerspectiveCamera(fov, 16 / 9);
  camera.position.set(x!, metres, z!);
  if (x === 20) camera.lookAt(20, 0, -60 - metres);
  else camera.lookAt(0, 0, -60);
  camera.updateMatrixWorld();
  const renderer = { getRenderTarget: () => ({ height: 1080 }) };
  turf.place.call(turf.meshes[0]!, renderer as never, null!, camera, null!, null!, null!);
  const counts = turf.meshes.map((mesh: Mesh) => (mesh.geometry as InstancedBufferGeometry).instanceCount); // prettier-ignore
  return { counts, dots: (turf.dots.value * metres) / DOT };
};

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

  it("are all drawn close by, only the widest from farther off, and none in a wide shot", () => {
    expect(seenFrom(0.5).counts).toEqual([10, 16, 16]);
    expect(seenFrom(3).counts).toEqual([0, 16, 16]);
    expect(seenFrom(7).counts).toEqual([0, 0, 16]);
    expect(seenFrom(14).counts).toEqual([0, 0, 0]);
  });

  it("are not drawn for a long lens far away, which would show an island of them", () => {
    for (const [x, y, z] of Object.values(STATIONS))
      if (Math.hypot(x, z + 60) > 2 * REACH * 4)
        for (const fov of [1.5, 5]) expect(seenFrom(y, fov, [x, z]).counts).toEqual([0, 0, 0]);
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
    expect(least).toBeLessThan(190);
    expect(others.map(Math.round)).toEqual([658, 1241, 1955]);
    const thick = ({ wide, blades, tufts }: (typeof LAWNS)["low"]): number => wide * blades * tufts;
    // Fewer blades are wider, so that the ground between them stays covered.
    expect(thick(low)).toBeGreaterThan(0.35 * thick(high));
  });
});
