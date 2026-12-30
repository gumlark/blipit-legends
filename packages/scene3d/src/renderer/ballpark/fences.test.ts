import type { CanvasTexture } from "three";
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Texture, Vector3 } from "three";
import { expect, it } from "vitest";

import { fenceDistance } from "../../field/geometry";
import { STATIONS } from "../cameras/stations";
import { designFor } from "./design";
import { createFences } from "./fences";
import { MeshBuilder } from "./meshBuilder";

const home = { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" };

const stand = () => {
  const metal = new MeshBuilder();
  const sheet = {
    texture: new Texture() as CanvasTexture,
    rect: () => [0, 0, 1, 1] as const,
    count: 4,
    house: () => 0,
    calm: [],
  };
  const fences = createFences(designFor("x", home), sheet, new MeshBuilder(), metal);
  return { metal, fences };
};

/** Reported: a post of the net, and its cable, across every play at the plate. */
it("puts no post or cable between the high camera and a play at the plate", () => {
  const { metal, fences } = stand();
  const beams = new Mesh(metal.build(), new MeshBasicMaterial({ side: DoubleSide }));
  const camera = new Vector3(...STATIONS.high_home);
  // Along the ground toward the mound for cables, and across behind the plate for posts.
  const spots = [-3, 0.5, 4].flatMap((x) => Array.from({ length: 200 }, (_, i) => [x, i / 20 - 4]));
  spots.push(...Array.from({ length: 140 }, (_, i) => [i / 10 - 7, 5]));
  const hidden = spots.filter(([x, z]) => {
    const toward = new Vector3(x, 0, z).sub(camera);
    const ray = new Raycaster(camera, toward.clone().normalize(), 0, toward.length() - 0.1);
    return ray.intersectObject(beams).length > 0;
  });
  expect(hidden).toEqual([]);
  beams.geometry.dispose();
  fences.dispose();
});

it("has wire between the bars of a foul pole's screen, for the ball to hit", () => {
  const { fences } = stand();
  const foot = fenceDistance(45) * Math.SQRT1_2;
  for (const side of [-1, 1]) {
    // From home, at heights between two bars.
    for (const y of [3.3, 10.4, 23.2]) {
      const middle = new Vector3(side * (foot - 0.21), y, -foot - 0.21);
      const from = new Vector3(0, y, 0);
      const toward = middle.clone().sub(from).normalize();
      const hits = new Raycaster(from, toward).intersectObject(fences.group);
      expect(hits.some(({ point }) => point.distanceTo(middle) < 0.02)).toBe(true);
    }
  }
  fences.dispose();
});
