import type { Object3D } from "three";
import { type BufferGeometry, Mesh, Raycaster, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";

import { drawnPark, struckPark } from "./parkAsHit.testHelper";

interface Solid {
  name: string;
  /** Its flat sides: which way each looks, and how far out it is. */
  sides: (readonly [out: Vector3, at: number])[];
}

/** Every solid as its flat sides, to tell how deep in it a spot is. */
const solidsOf = (park: Object3D): Solid[] => {
  const solids: Solid[] = [];
  park.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const geometry = mesh.geometry as BufferGeometry;
    const at = (geometry.index ? geometry.toNonIndexed() : geometry).getAttribute("position");
    const sides: Solid["sides"] = [];
    for (let i = 0; i < at.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) =>
        new Vector3().fromBufferAttribute(at, i + k).applyMatrix4(mesh.matrixWorld),
      ) as [Vector3, Vector3, Vector3];
      const out = b.clone().sub(a).cross(c.sub(a));
      if (out.length() < 1e-9) continue;
      sides.push([out.normalize(), out.dot(a)]);
    }
    solids.push({ name: mesh.name, sides });
  });
  return solids;
};
/** Metres from a spot to the nearest solid, or a little less. Below zero inside one. */
const outOf = (solids: readonly Solid[], spot: Vector3) => {
  let nearest = { metres: Infinity, name: "" };
  for (const { name, sides } of solids) {
    let metres = -Infinity;
    for (const [out, at] of sides) {
      metres = Math.max(metres, out.dot(spot) - at);
      if (metres > nearest.metres) break;
    }
    if (metres < nearest.metres) nearest = { metres, name };
  }
  return nearest;
};

const cast = (from: Vector3, way: Vector3, park: Object3D) =>
  new Raycaster(from, way, 0, 300).intersectObject(park, true)[0];

/** Metres that the two may be apart. Signs stand a little before the padding. */
const near = (name: string) => {
  // Rows are steps, and the slope over them is a straight one.
  if (/^(seats|roof canopy)/.test(name)) return 0.65;
  // The bench and what lies on it are drawn before the back wall.
  return /^(dugout|rail)/.test(name) ? 0.5 : 0.13;
};

/** Looks around from the middle of the infield, and lists where the two parks are not the same. */
const differences = (heights: readonly number[], step: number): string[] => {
  const found: string[] = [];
  const from = new Vector3(0, 1.2, -30);
  heights.forEach((up, row) => {
    for (let around = row * 0.7; around < 360; around += step) {
      const [a, e] = [around, up].map((d) => (d * Math.PI) / 180) as [number, number];
      const way = new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
      const [drawn, struck] = [cast(from, way, parks.drawn), cast(from, way, parks.struck)];
      const seen = drawn && outOf(parks.solids, drawn.point);
      const where = `${around.toFixed(1)}° around, ${up}° up`;
      if (seen && Math.abs(seen.metres) > near(seen.name))
        found.push(`${where}: drawn ${seen.metres.toFixed(2)} m from ${seen.name}`);
      // Between the bars of a rail or a pole's screen one sees through to what is behind it.
      if (!struck || /^(rail|pole)/.test(struck.object.name)) continue;
      const out = struck.face!.normal.clone().transformDirection(struck.object.matrixWorld);
      const gap = Math.min(
        ...[1, -1].map((side) => {
          const start = struck.point.clone().addScaledVector(out, -side * 0.001);
          return cast(start, out.clone().multiplyScalar(side), parks.drawn)?.distance ?? Infinity;
        }),
      );
      if (gap > near(struck.object.name))
        found.push(`${where}: ${struck.object.name} is ${gap.toFixed(2)} m from what is drawn`);
    }
  });
  return found;
};

let parks: { drawn: Object3D; struck: Object3D; solids: Solid[] };
beforeAll(() => {
  const struck = struckPark();
  parks = { drawn: drawnPark(), struck, solids: solidsOf(struck) };
});

describe("the park that a ball strikes is the one that is drawn", () => {
  it("at the walls, the backstop and the dugouts", () => {
    expect(differences([-0.7, 0.3], 4.1)).toEqual([]);
  });

  it("at the net, the hill, the dark wall and the seats", () => {
    expect(differences([1.6, 4, 7], 7.3)).toEqual([]);
  });
});
